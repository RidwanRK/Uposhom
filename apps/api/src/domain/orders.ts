/**
 * Medicine orders: a customer picks medicines, then a store. The store's own staff deliver (or the
 * customer collects) and the customer pays cash. Prices are fixed: each medicine's catalogue price,
 * copied into the order when it is placed, plus a delivery charge by distance that the pharmacy
 * keeps. A pharmacy can say which medicines it has, never change a price.
 *
 * Every listed store receives orders. Partners (an active pharmacy plan) also get an SMS for a new
 * order, as they are Applink subscribers; everyone gets a push.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { getDrugById } from '@uposhom/ai';
import { addDays, dhakaMidnight, toDhakaDate, toDhakaIso } from '@uposhom/schedule-engine';
import type {
  AttachablePrescription,
  CreateOrderBody,
  CustomerOrder,
  OrderItemInput,
  OrderLine,
  OrderQuoteBody,
  OrderQuoteResponse,
  PharmacyDashboard,
  PharmacyOrder,
  QuoteStore,
} from '@uposhom/shared';
import { DomainError } from './errors.js';
import { ensurePharmacyStore, km } from './features.js';
import type {
  DomainStore,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PharmacyRecord,
} from './types.js';

const MIN = 60_000;
const DAY = 86_400_000;

export const ORDER_JOB = { queue: 'job.orders.sweep', cron: '*/5 * * * *' } as const;

export const ORDER_RULES = {
  /** A new order waits this long for the pharmacy. */
  respondMinutes: 30,
  /** The pharmacy is reminded once after this long. */
  remindAfterMinutes: 15,
  /** A smaller order waits this long for the customer's approval. */
  approveHours: 2,
  /** Pickup stores are offered within this distance of the customer. */
  pickupMaxKm: 10,
  maxOpenPerCustomer: 2,
  /**
   * This many failed deliveries in the window pause a customer's ordering, only when they come
   * from at least `failedStoresToPause` different stores (one store alone cannot pause anyone)
   * and only for reasons that are the customer's (not OTHER).
   */
  failedToPause: 2,
  failedStoresToPause: 2,
  failedWindowDays: 30,
  /** A sent-out or ready order the store never completes closes on its own after this long. */
  completeWithinHours: 48,
  /** After `maxCodeAttempts` wrong codes, entering a code pauses this long, then starts over. */
  codeLockMinutes: 15,
  /** The pharmacy stops seeing the customer's contact this long after the order ends. */
  contactHiddenAfterDays: 7,
  maxCodeAttempts: 5,
  quoteStores: 20,
  listLimit: 50,
} as const;

/** Delivery charge: base + per km × whole km (rounded up), up to `maxKm`. Set by Uposhom. */
export interface DeliveryRates {
  baseFeePaisa: number;
  perKmPaisa: number;
  maxKm: number;
}

export const DEFAULT_DELIVERY: DeliveryRates = { baseFeePaisa: 3000, perKmPaisa: 1000, maxKm: 5 };

/** The rates from DELIVERY_BASE_FEE, DELIVERY_PER_KM_FEE (decimal BDT) and DELIVERY_MAX_KM. */
export function deliveryRates(env: {
  DELIVERY_BASE_FEE?: string | undefined;
  DELIVERY_PER_KM_FEE?: string | undefined;
  DELIVERY_MAX_KM?: number | undefined;
}): DeliveryRates {
  const paisa = (v: string | undefined, d: number) => (v ? Math.round(Number(v) * 100) : d);
  return {
    baseFeePaisa: paisa(env.DELIVERY_BASE_FEE, DEFAULT_DELIVERY.baseFeePaisa),
    perKmPaisa: paisa(env.DELIVERY_PER_KM_FEE, DEFAULT_DELIVERY.perKmPaisa),
    maxKm: env.DELIVERY_MAX_KM || DEFAULT_DELIVERY.maxKm,
  };
}

export function deliveryFeePaisa(distanceKm: number, rates: DeliveryRates): number {
  return rates.baseFeePaisa + rates.perKmPaisa * Math.max(1, Math.ceil(distanceKm - 1e-9));
}

const OPEN: OrderStatus[] = [
  'REQUESTED',
  'AWAITING_CUSTOMER',
  'ACCEPTED',
  'OUT_FOR_DELIVERY',
  'READY_FOR_PICKUP',
];
const isOpen = (s: OrderStatus) => OPEN.includes(s);

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () =>
  Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
const newId = () => `ord_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
const taka = (paisa: number) => Math.round(paisa) / 100;
const iso = (d: Date | null) => (d ? toDhakaIso(d.getTime()) : null);
const toBnDigits = (v: string | number) =>
  String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'.charAt(Number(d)));

/** 01XXXXXXXXX, whatever prefix was typed. */
const localNumber = (phone: string) => phone.replace(/^\+?88/, '');

export interface OrderDeps {
  store: DomainStore;
  now: () => Date;
  isPremium: (userId: string) => Promise<boolean>;
  accountType: (userId: string) => Promise<'INDIVIDUAL' | 'PHARMACY' | null>;
  /** The account's Applink subscriber id, when it has one. */
  subscriberOf: (userId: string) => Promise<string | null>;
  useSms: (userId: string) => Promise<{ allowed: boolean }>;
  sendSms: (msg: {
    subscriberId: string;
    message: string;
    purpose: string;
    idempotencyKey: string;
  }) => Promise<void>;
  push: (msg: {
    userId: string;
    title: string;
    body: string;
    data: Record<string, string>;
    idempotencyKey: string;
  }) => Promise<void>;
  encryptPhone: (phone: string) => string;
  decryptPhone: (enc: string) => string | null;
  delivery: DeliveryRates;
  log: { info: (obj: object, msg: string) => void; warn?: (obj: object, msg: string) => void };
}

const QUOTE_STAT_DEDUP_MS = 5 * MIN;
const QUOTE_STAT_DEDUP_MAX = 2000;

export function createOrderService(deps: OrderDeps) {
  const { store } = deps;
  const recentQuoteStats = new Map<string, number>();

  /** True once per (customer, Dhaka day, set of medicines) within 5 minutes so qty taps don't inflate stats. */
  function shouldCountQuoteStat(
    userId: string,
    day: string,
    drugIds: string[],
    nowMs: number,
  ): boolean {
    const key = `${userId}|${day}|${[...drugIds].sort().join(',')}`;
    const prev = recentQuoteStats.get(key);
    if (prev !== undefined && nowMs - prev < QUOTE_STAT_DEDUP_MS) return false;
    if (recentQuoteStats.size >= QUOTE_STAT_DEDUP_MAX) {
      const oldest = recentQuoteStats.keys().next().value;
      if (oldest !== undefined) recentQuoteStats.delete(oldest);
    }
    recentQuoteStats.set(key, nowMs);
    return true;
  }

  // ---------------------------------------------------------------- pricing

  type Priced = OrderLine & { unitPricePaisa: number };

  /** The chosen medicines at their catalogue prices. */
  function price(items: OrderItemInput[]): Priced[] {
    const seen = new Set<string>();
    return items.map((i) => {
      if (seen.has(i.drugId)) {
        throw new DomainError('INVALID_INPUT', 400, { message: 'DUPLICATE_ITEM' });
      }
      seen.add(i.drugId);
      const d = getDrugById(i.drugId);
      if (!d) throw new DomainError('NOT_FOUND', 404, { details: { drugId: i.drugId } });
      const unitPricePaisa = Math.round(d.indicativePrice * 100);
      if (!(unitPricePaisa > 0)) {
        throw new DomainError('INVALID_INPUT', 400, {
          message: 'NO_PRICE',
          details: { drugId: i.drugId },
        });
      }
      return {
        drugId: d.id,
        nameEn: d.nameEn,
        nameBn: d.nameBn,
        strength: d.strength,
        form: d.form,
        unitPrice: taka(unitPricePaisa),
        unitPricePaisa,
        qty: i.qty,
        lineTotal: taka(unitPricePaisa * i.qty),
      };
    });
  }

  const sumPaisa = (lines: Array<{ unitPricePaisa: number; qty: number }>) =>
    lines.reduce((s, l) => s + l.unitPricePaisa * l.qty, 0);

  /** Stores that can take orders: filled in, and their owner still has an account. */
  const orderable = (p: PharmacyRecord) => !!p.name && !!p.ownerUserId;

  const distanceTo = (p: PharmacyRecord, at: { lat: number; lng: number } | null) =>
    at && p.lat !== null && p.lng !== null ? km(at, { lat: p.lat, lng: p.lng }) : null;

  const pointOf = (b: { lat?: number | undefined; lng?: number | undefined }) =>
    b.lat !== undefined && b.lng !== undefined ? { lat: b.lat, lng: b.lng } : null;

  // ---------------------------------------------------------------- customer

  async function requireCustomer(userId: string): Promise<void> {
    if ((await deps.accountType(userId)) === 'PHARMACY') throw new DomainError('FORBIDDEN', 403);
  }

  /** Pharmacy id -> which of these medicines its owner marked in stock. Not listed means no. */
  async function stockedBy(drugIds: string[]): Promise<Map<string, Set<string>>> {
    const has = new Map<string, Set<string>>();
    for (const id of drugIds) {
      for (const s of await store.pharmacies.stockForDrug(id)) {
        if (s.inStock) has.set(s.pharmacyId, (has.get(s.pharmacyId) ?? new Set()).add(id));
      }
    }
    return has;
  }

  /** POST /orders/quote: the store picker. Only stores with at least one of the medicines. */
  async function quote(userId: string, body: OrderQuoteBody): Promise<OrderQuoteResponse> {
    await requireCustomer(userId);
    const lines = price(body.items);
    const at = pointOf(body);
    if (body.fulfilment === 'DELIVERY' && !at) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'LOCATION' });
    }
    const itemsTotalPaisa = sumPaisa(lines);

    const has = await stockedBy(lines.map((l) => l.drugId));

    const rows: QuoteStore[] = [];
    const without: string[] = []; // stores in reach that have none of the medicines
    for (const p of await store.pharmacies.list()) {
      if (!orderable(p)) continue;
      const d = distanceTo(p, at);
      let fee: number | null = null;
      if (body.fulfilment === 'DELIVERY') {
        if (d === null || d > deps.delivery.maxKm) continue;
        fee = deliveryFeePaisa(d, deps.delivery);
      } else if (at && (d === null || d > ORDER_RULES.pickupMaxKm)) {
        continue;
      }
      const inStockCount = has.get(p.id)?.size ?? 0;
      if (inStockCount === 0) {
        without.push(p.id);
        continue;
      }
      rows.push({
        pharmacyId: p.id,
        name: p.name,
        address: p.address ?? '',
        phone: p.phone ?? '',
        distanceKm: d === null ? null : Math.round(d * 10) / 10,
        isPartner: await deps.isPremium(p.ownerUserId!),
        inStockCount,
        itemCount: lines.length,
        itemsTotal: taka(itemsTotalPaisa),
        deliveryFee: fee === null ? null : taka(fee),
        total: taka(itemsTotalPaisa + (fee ?? 0)),
      });
    }
    rows.sort(
      (a, b) =>
        b.inStockCount - a.inStockCount ||
        Number(b.isPartner) - Number(a.isPartner) ||
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity),
    );
    const shown = rows.slice(0, ORDER_RULES.quoteStores);

    // For each store's dashboard: shown, and the medicines customers wanted that it did not have
    // (also when that kept it off the list, so the owner sees what to stock).
    // Deduplicated per customer + medicine set within 5 minutes so +/- quantity taps don't inflate metrics.
    const nowMs = deps.now().getTime();
    const day = toDhakaDate(nowMs);
    if (
      shown.length + without.length > 0 &&
      shouldCountQuoteStat(
        userId,
        day,
        lines.map((l) => l.drugId),
        nowMs,
      )
    ) {
      await store.pharmacyStats
        .bump([
          ...shown.flatMap((s) => [
            { pharmacyId: s.pharmacyId, day, drugBrandId: '', shown: 1, missed: 0 },
            ...lines.map((l) => ({
              pharmacyId: s.pharmacyId,
              day,
              drugBrandId: l.drugId,
              shown: 1,
              missed: has.get(s.pharmacyId)?.has(l.drugId) ? 0 : 1,
            })),
          ]),
          ...without.flatMap((pharmacyId) =>
            lines.map((l) => ({ pharmacyId, day, drugBrandId: l.drugId, shown: 0, missed: 1 })),
          ),
        ])
        .catch(() => undefined);
    }

    return {
      lines: lines.map(({ unitPricePaisa: _, ...l }) => l),
      itemsTotal: taka(itemsTotalPaisa),
      stores: shown,
    };
  }

  /** POST /orders */
  async function create(userId: string, body: CreateOrderBody): Promise<CustomerOrder> {
    await requireCustomer(userId);
    const pharmacy = await store.pharmacies.findById(body.pharmacyId);
    if (!pharmacy || !orderable(pharmacy)) throw new DomainError('NOT_FOUND', 404);

    const now = deps.now();
    const recent = await store.orders.listForCustomer(userId, ORDER_RULES.listLimit);
    if (recent.filter((r) => isOpen(r.order.status)).length >= ORDER_RULES.maxOpenPerCustomer) {
      throw new DomainError('LIMIT_REACHED', 409, { message: 'OPEN_ORDERS' });
    }
    const since = now.getTime() - ORDER_RULES.failedWindowDays * DAY;
    const failed = recent.filter(
      (r) =>
        r.order.status === 'FAILED' &&
        r.order.closeReason !== 'OTHER' &&
        (r.order.closedAt?.getTime() ?? 0) >= since,
    );
    const failedStores = new Set(failed.map((r) => r.order.pharmacyId)).size;
    if (
      failed.length >= ORDER_RULES.failedToPause &&
      failedStores >= ORDER_RULES.failedStoresToPause
    ) {
      throw new DomainError('FORBIDDEN', 403, { message: 'ORDERING_PAUSED' });
    }

    const lines = price(body.items);
    // The same rule as the store picker: a screen left open must not order from an empty shelf.
    if (!(await stockedBy(lines.map((l) => l.drugId))).has(pharmacy.id)) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'NOT_IN_STOCK' });
    }
    const at = pointOf(body);
    const address = body.address?.trim() ?? '';
    let feePaisa = 0;
    const d = distanceTo(pharmacy, at);
    if (body.fulfilment === 'DELIVERY') {
      if (!at || !address) throw new DomainError('INVALID_INPUT', 400, { message: 'ADDRESS' });
      if (d === null || d > deps.delivery.maxKm) {
        throw new DomainError('INVALID_INPUT', 400, { message: 'TOO_FAR' });
      }
      feePaisa = deliveryFeePaisa(d, deps.delivery);
    }

    let prescriptionId: string | null = null;
    if (body.prescriptionId) {
      const rx = await store.prescriptions.findById(body.prescriptionId);
      const role = rx ? await store.profiles.roleOf(userId, rx.profileId) : null;
      if (!rx || rx.status !== 'CONFIRMED' || !role) throw new DomainError('NOT_FOUND', 404);
      if (rx.stoppedAt) {
        throw new DomainError('INVALID_INPUT', 400, { message: 'PRESCRIPTION_OFF' });
      }
      prescriptionId = rx.id;
    }

    const order: OrderRecord = {
      id: newId(),
      code: newCode(),
      pharmacyId: pharmacy.id,
      customerUserId: userId,
      prescriptionId,
      fulfilment: body.fulfilment,
      status: 'REQUESTED',
      itemsTotalPaisa: sumPaisa(lines),
      deliveryFeePaisa: feePaisa,
      distanceKm: d === null ? null : Math.round(d * 10) / 10,
      contactName: body.contactName.trim(),
      contactPhoneEnc: deps.encryptPhone(localNumber(body.contactPhone)),
      address: address || null,
      lat: at?.lat ?? null,
      lng: at?.lng ?? null,
      note: body.note?.trim() || null,
      handoverCode: String(randomInt(10_000)).padStart(4, '0'),
      codeAttempts: 0,
      codeLockedUntil: null,
      closeReason: null,
      createdAt: now,
      expiresAt: new Date(now.getTime() + ORDER_RULES.respondMinutes * MIN),
      remindedAt: null,
      respondedAt: null,
      dispatchedAt: null,
      closedAt: null,
    };
    const items: OrderItemRecord[] = lines.map((l, position) => ({
      orderId: order.id,
      position,
      drugBrandId: l.drugId,
      nameEn: l.nameEn,
      nameBn: l.nameBn,
      strength: l.strength,
      form: l.form,
      unitPricePaisa: l.unitPricePaisa,
      qty: l.qty,
      available: null,
    }));
    await store.orders.create(order, items);
    await tellPharmacy(pharmacy, order, 'new', {
      title: 'নতুন অর্ডার',
      body: `${order.code}: ${toBnDigits(items.length)}টি ওষুধ, ${fulfilmentBn(order)}, ৳${toBnDigits(taka(order.itemsTotalPaisa + order.deliveryFeePaisa))}`,
      sms: `উপশম: নতুন অর্ডার ${order.code}, ${toBnDigits(items.length)}টি ওষুধ (${fulfilmentBn(order)})। ${toBnDigits(ORDER_RULES.respondMinutes)} মিনিটের মধ্যে অ্যাপে উত্তর দিন।`,
    });
    deps.log.info({ orderId: order.id, pharmacyId: pharmacy.id }, 'order placed');
    return customerView(order, items, pharmacy);
  }

  /** GET /orders/prescriptions: confirmed prescriptions of the last year, newest first. */
  async function attachable(userId: string): Promise<{ prescriptions: AttachablePrescription[] }> {
    await requireCustomer(userId);
    const since = new Date(deps.now().getTime() - 365 * DAY);
    type Found = {
      profileName: string;
      confirmedAt: Date;
      active: boolean;
      items: Array<{ brandName: string; strength: string | null; position: number }>;
    };
    const byId = new Map<string, Found>();
    for (const { profile } of await store.profiles.listForUser(userId)) {
      for (const { item, confirmedAt, active } of await store.items.confirmedForProfile(
        profile.id,
        since,
      )) {
        const rx = byId.get(item.prescriptionId) ?? {
          profileName: profile.name,
          confirmedAt,
          active,
          items: [],
        };
        rx.items.push({
          brandName: item.brandName,
          strength: item.strength,
          position: item.position,
        });
        byId.set(item.prescriptionId, rx);
      }
    }
    const prescriptions = [...byId.entries()]
      .sort(([, a], [, b]) => b.confirmedAt.getTime() - a.confirmedAt.getTime())
      .slice(0, 20)
      .map(([id, rx]) => ({
        id,
        profileName: rx.profileName,
        confirmedAt: iso(rx.confirmedAt)!,
        active: rx.active,
        items: rx.items
          .sort((a, b) => a.position - b.position)
          .map(({ brandName, strength }) => ({ brandName, strength })),
      }));
    return { prescriptions };
  }

  async function customerOrder(userId: string, id: string) {
    const found = await store.orders.findById(id);
    if (!found || found.order.customerUserId !== userId) throw new DomainError('NOT_FOUND', 404);
    return found;
  }

  async function listMine(userId: string): Promise<{ orders: CustomerOrder[] }> {
    const rows = await store.orders.listForCustomer(userId, ORDER_RULES.listLimit);
    const shops = new Map<string, PharmacyRecord | null>();
    const out: CustomerOrder[] = [];
    for (const { order, items } of rows) {
      if (!shops.has(order.pharmacyId)) {
        shops.set(order.pharmacyId, await store.pharmacies.findById(order.pharmacyId));
      }
      out.push(customerView(order, items, shops.get(order.pharmacyId) ?? null));
    }
    return { orders: out };
  }

  async function getMine(userId: string, id: string): Promise<CustomerOrder> {
    const { order, items } = await customerOrder(userId, id);
    return customerView(order, items, await store.pharmacies.findById(order.pharmacyId));
  }

  /** If an order has already passed expiresAt before the 5-minute sweep ran, expire it now and throw ORDER_STATE. */
  async function refuseIfExpired(order: OrderRecord, now: Date): Promise<void> {
    if (!order.expiresAt || order.expiresAt.getTime() > now.getTime()) return;
    const next = await store.orders.update(order.id, [order.status], {
      status: 'EXPIRED',
      closeReason: order.status === 'REQUESTED' ? 'NO_RESPONSE' : 'NO_APPROVAL',
      closedAt: now,
      expiresAt: null,
    });
    // The sweep only looks at open orders, so the other side hears about it from here.
    if (next) await tellExpired(next, order.status === 'REQUESTED');
    throw new DomainError('ORDER_STATE', 409);
  }

  /** The message for an order that ran out: the customer when the store never answered, else the store. */
  async function tellExpired(order: OrderRecord, waitingForStore: boolean): Promise<void> {
    if (waitingForStore) {
      await tellCustomer(order, 'expired', {
        title: 'ফার্মেসি উত্তর দেয়নি',
        body: `অর্ডার ${order.code} বাতিল হয়েছে। অন্য দোকানে পাঠিয়ে দেখুন।`,
      });
      return;
    }
    const pharmacy = await store.pharmacies.findById(order.pharmacyId);
    if (pharmacy) {
      await tellPharmacy(pharmacy, order, 'expired', {
        title: 'অর্ডার বাতিল',
        body: `${order.code}: গ্রাহক সময়মতো রাজি হননি।`,
      });
    }
  }

  /** POST /orders/:id/approve: the customer takes the smaller order. */
  async function approve(userId: string, id: string): Promise<CustomerOrder> {
    const { order } = await customerOrder(userId, id);
    if (order.status === 'AWAITING_CUSTOMER') await refuseIfExpired(order, deps.now());
    const next = await transition(order.id, ['AWAITING_CUSTOMER'], {
      status: 'ACCEPTED',
      expiresAt: null,
    });
    const pharmacy = await store.pharmacies.findById(order.pharmacyId);
    if (pharmacy) {
      await tellPharmacy(pharmacy, next, 'approved', {
        title: 'গ্রাহক রাজি হয়েছেন',
        body: `${next.code}: যা আছে তা দিয়েই অর্ডারটি তৈরি করুন।`,
      });
    }
    return getMine(userId, id);
  }

  /** POST /orders/:id/cancel: before it leaves the store. */
  async function cancel(userId: string, id: string): Promise<CustomerOrder> {
    const { order } = await customerOrder(userId, id);
    const next = await transition(order.id, ['REQUESTED', 'AWAITING_CUSTOMER', 'ACCEPTED'], {
      status: 'CANCELLED',
      closeReason: 'CUSTOMER',
      closedAt: deps.now(),
      expiresAt: null,
    });
    const pharmacy = await store.pharmacies.findById(order.pharmacyId);
    if (pharmacy) {
      await tellPharmacy(pharmacy, next, 'cancelled', {
        title: 'অর্ডার বাতিল',
        body: `${next.code}: গ্রাহক অর্ডারটি বাতিল করেছেন।`,
      });
    }
    return getMine(userId, id);
  }

  // ---------------------------------------------------------------- pharmacy

  async function ownStore(userId: string): Promise<PharmacyRecord> {
    if ((await deps.accountType(userId)) !== 'PHARMACY') throw new DomainError('FORBIDDEN', 403);
    return ensurePharmacyStore(store, userId, await deps.isPremium(userId), deps.now());
  }

  async function storeOrder(userId: string, id: string) {
    const pharmacy = await ownStore(userId);
    const found = await store.orders.findById(id);
    if (!found || found.order.pharmacyId !== pharmacy.id) throw new DomainError('NOT_FOUND', 404);
    return { pharmacy, ...found };
  }

  async function listForStore(userId: string): Promise<{ orders: PharmacyOrder[] }> {
    const pharmacy = await ownStore(userId);
    // Always include every open order even if >50 closed orders exist, merged newest-first.
    const [openRows, recentRows] = await Promise.all([
      store.orders.listOpenForPharmacy(pharmacy.id),
      store.orders.listForPharmacy(pharmacy.id, ORDER_RULES.listLimit),
    ]);
    const byId = new Map<string, (typeof openRows)[number]>();
    for (const r of openRows) byId.set(r.order.id, r);
    for (const r of recentRows) if (!byId.has(r.order.id)) byId.set(r.order.id, r);
    const merged = [...byId.values()].sort(
      (a, b) =>
        b.order.createdAt.getTime() - a.order.createdAt.getTime() ||
        b.order.id.localeCompare(a.order.id),
    );
    const out: PharmacyOrder[] = [];
    for (const { order, items } of merged) out.push(await pharmacyView(order, items));
    return { orders: out };
  }

  async function getForStore(userId: string, id: string): Promise<PharmacyOrder> {
    const { order, items } = await storeOrder(userId, id);
    return pharmacyView(order, items);
  }

  /**
   * POST /pharmacies/me/orders/:id/respond: which medicines the store has. All of them: accepted.
   * Some: the customer approves the smaller order. None: declined. The answer also updates the
   * store's stock in search.
   */
  async function respond(
    userId: string,
    id: string,
    answer: Array<{ drugId: string; available: boolean }>,
  ): Promise<PharmacyOrder> {
    const { pharmacy, order, items } = await storeOrder(userId, id);
    const byDrug = new Map(answer.map((a) => [a.drugId, a.available]));
    if (byDrug.size !== answer.length || byDrug.size !== items.length) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'ITEMS' });
    }
    for (const i of items) {
      if (!byDrug.has(i.drugBrandId)) {
        throw new DomainError('INVALID_INPUT', 400, { message: 'ITEMS' });
      }
    }
    const now = deps.now();
    if (order.status === 'REQUESTED') await refuseIfExpired(order, now);
    const have = items.filter((i) => byDrug.get(i.drugBrandId));
    const availability = items.map((i) => ({
      drugBrandId: i.drugBrandId,
      available: byDrug.get(i.drugBrandId)!,
    }));
    const patch =
      have.length === 0
        ? {
            status: 'DECLINED' as const,
            closeReason: 'OUT_OF_STOCK',
            closedAt: now,
            expiresAt: null,
          }
        : have.length === items.length
          ? { status: 'ACCEPTED' as const, expiresAt: null }
          : {
              status: 'AWAITING_CUSTOMER' as const,
              expiresAt: new Date(now.getTime() + ORDER_RULES.approveHours * 60 * MIN),
            };
    const next = await transition(
      order.id,
      ['REQUESTED'],
      { ...patch, respondedAt: now, itemsTotalPaisa: sumPaisa(have) },
      availability,
    );

    for (const a of availability) {
      await store.pharmacies.setStock({
        pharmacyId: pharmacy.id,
        drugBrandId: a.drugBrandId,
        inStock: a.available,
        updatedAt: now,
      });
    }

    const message =
      next.status === 'ACCEPTED'
        ? { title: 'অর্ডার গ্রহণ করা হয়েছে', body: `${pharmacy.name} আপনার অর্ডার তৈরি করছে।` }
        : next.status === 'AWAITING_CUSTOMER'
          ? {
              title: 'কিছু ওষুধ নেই',
              body: `${pharmacy.name}-এ ${toBnDigits(items.length - have.length)}টি ওষুধ নেই। বাকিগুলো নেবেন কি না জানান।`,
            }
          : { title: 'অর্ডার নেওয়া যায়নি', body: `${pharmacy.name}-এ এই ওষুধগুলো নেই।` };
    await tellCustomer(next, 'responded', message);
    return getForStore(userId, id);
  }

  /** POST /pharmacies/me/orders/:id/decline */
  async function decline(userId: string, id: string, reason: string): Promise<PharmacyOrder> {
    const { pharmacy, order } = await storeOrder(userId, id);
    // An order already past its time is expired, not declined (it did not ask the store in time).
    if (order.status === 'REQUESTED' || order.status === 'AWAITING_CUSTOMER') {
      await refuseIfExpired(order, deps.now());
    }
    const next = await transition(order.id, ['REQUESTED', 'AWAITING_CUSTOMER', 'ACCEPTED'], {
      status: 'DECLINED',
      closeReason: reason,
      closedAt: deps.now(),
      respondedAt: order.respondedAt ?? deps.now(),
      expiresAt: null,
    });
    await tellCustomer(next, 'declined', {
      title: 'অর্ডার নেওয়া যায়নি',
      body: `${pharmacy.name} অর্ডারটি নিতে পারেনি। অন্য দোকানে চেষ্টা করুন।`,
    });
    return getForStore(userId, id);
  }

  /** POST /pharmacies/me/orders/:id/dispatch: on its way, or ready at the counter. */
  async function dispatch(userId: string, id: string): Promise<PharmacyOrder> {
    const { pharmacy, order } = await storeOrder(userId, id);
    const delivery = order.fulfilment === 'DELIVERY';
    const now = deps.now();
    const next = await transition(order.id, ['ACCEPTED'], {
      status: delivery ? 'OUT_FOR_DELIVERY' : 'READY_FOR_PICKUP',
      dispatchedAt: now,
      // Not left open forever if the store never enters the code (it would hold one of the
      // customer's two open orders, which they cannot cancel once it has left the store).
      expiresAt: new Date(now.getTime() + ORDER_RULES.completeWithinHours * 60 * MIN),
    });
    await tellCustomer(
      next,
      'dispatched',
      delivery
        ? { title: 'অর্ডার পথে আছে', body: `${pharmacy.name} থেকে ওষুধ আসছে। কোডটি হাতে রাখুন।` }
        : {
            title: 'অর্ডার তৈরি',
            body: `${pharmacy.name}-এ আপনার ওষুধ তৈরি। দোকানে কোডটি দেখান।`,
          },
      delivery
        ? `উপশম: আপনার অর্ডার ${next.code} পথে আছে। মূল্য নগদে দিন, কোড অ্যাপে আছে।`
        : `উপশম: আপনার অর্ডার ${next.code} দোকানে তৈরি। কোড অ্যাপে আছে।`,
    );
    return getForStore(userId, id);
  }

  /** POST /pharmacies/me/orders/:id/complete: the customer's code, at the door or the counter. */
  async function complete(userId: string, id: string, code: string): Promise<PharmacyOrder> {
    const { order } = await storeOrder(userId, id);
    const from: OrderStatus[] = ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'];
    if (!from.includes(order.status)) throw new DomainError('ORDER_STATE', 409);
    const now = deps.now();
    const locked = (until: Date | null) => {
      const minutes = until ? Math.ceil((until.getTime() - now.getTime()) / MIN) : 0;
      return new DomainError('RATE_LIMITED', 429, { details: { retryAfterMinutes: minutes } });
    };
    if (order.codeAttempts >= ORDER_RULES.maxCodeAttempts) {
      // Paused for a while, never for good: the customer may still be at the counter.
      if (order.codeLockedUntil && order.codeLockedUntil.getTime() > now.getTime()) {
        throw locked(order.codeLockedUntil);
      }
      const reset = await store.orders.update(order.id, from, {
        codeAttempts: 0,
        codeLockedUntil: null,
      });
      if (!reset) throw new DomainError('ORDER_STATE', 409);
    }
    if (code !== order.handoverCode) {
      const lockUntil = new Date(now.getTime() + ORDER_RULES.codeLockMinutes * MIN);
      const nextAttempts = await store.orders.incrementCodeAttempts(
        order.id,
        from,
        ORDER_RULES.maxCodeAttempts,
        lockUntil,
      );
      if (nextAttempts === null) {
        const fresh = await store.orders.findById(order.id);
        throw locked(fresh?.order.codeLockedUntil ?? lockUntil);
      }
      const attemptsLeft = ORDER_RULES.maxCodeAttempts - nextAttempts;
      throw new DomainError('INVALID_CODE', 400, {
        details: {
          attemptsLeft,
          ...(attemptsLeft === 0 ? { retryAfterMinutes: ORDER_RULES.codeLockMinutes } : {}),
        },
      });
    }
    const next = await transition(order.id, from, {
      status: order.fulfilment === 'DELIVERY' ? 'DELIVERED' : 'COLLECTED',
      closedAt: now,
      expiresAt: null,
    });
    await tellCustomer(next, 'completed', {
      title: 'অর্ডার সম্পন্ন',
      body: 'ওষুধ বুঝে পেয়েছেন। উপশম ব্যবহারের জন্য ধন্যবাদ।',
    });
    return getForStore(userId, id);
  }

  /** POST /pharmacies/me/orders/:id/fail: nobody at the door, refused, or never came. */
  async function fail(userId: string, id: string, reason: string): Promise<PharmacyOrder> {
    const { order } = await storeOrder(userId, id);
    const next = await transition(order.id, ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'], {
      status: 'FAILED',
      closeReason: reason,
      closedAt: deps.now(),
      expiresAt: null,
    });
    await tellCustomer(next, 'failed', {
      title: 'অর্ডার সম্পন্ন হয়নি',
      body: 'ফার্মেসি আপনাকে পায়নি। প্রয়োজনে আবার অর্ডার করুন।',
    });
    return getForStore(userId, id);
  }

  // ---------------------------------------------------------------- the dashboard

  /**
   * GET /pharmacies/me/dashboard: what Uposhom brought the store in the last 7 or 30 Dhaka days
   * (today included). Lost demand is a Partner feature.
   */
  async function dashboard(userId: string, days: 7 | 30): Promise<PharmacyDashboard> {
    const pharmacy = await ownStore(userId);
    const partner = await deps.isPremium(userId);
    const today = toDhakaDate(deps.now().getTime());
    const start = addDays(dhakaMidnight(today)!, -(days - 1));
    const fromDay = toDhakaDate(start);
    const rows = await store.orders.listForPharmacySince(pharmacy.id, new Date(start));
    const stats = await store.pharmacyStats.since(pharmacy.id, fromDay);

    const DONE: OrderStatus[] = ['DELIVERED', 'COLLECTED'];
    const done = rows.filter((r) => DONE.includes(r.order.status));
    const answered = rows.filter((r) => r.order.respondedAt !== null);
    const accepted = answered.filter((r) => r.order.status !== 'DECLINED');
    // Still-pending REQUESTED orders haven't been decided yet, and an order the customer cancelled
    // before the store answered was never the store's to decide: neither counts against it.
    const decided = rows.filter(
      (r) =>
        r.order.status !== 'REQUESTED' &&
        !(r.order.status === 'CANCELLED' && r.order.respondedAt === null),
    );
    const responseMinutes = answered.map(
      (r) => (r.order.respondedAt!.getTime() - r.order.createdAt.getTime()) / MIN,
    );

    // Customers: the account when known; an erased customer counts once per order.
    const perCustomer = new Map<string, number>();
    for (const r of done) {
      const key = r.order.customerUserId ?? `order:${r.order.id}`;
      perCustomer.set(key, (perCustomer.get(key) ?? 0) + 1);
    }

    const daily = Array.from({ length: days }, (_, i) => {
      const date = toDhakaDate(addDays(start, i));
      const onDay = rows.filter((r) => toDhakaDate(r.order.createdAt.getTime()) === date);
      return {
        date,
        received: onDay.length,
        completed: onDay.filter((r) => DONE.includes(r.order.status)).length,
      };
    });

    const top = new Map<string, { item: OrderItemRecord; qty: number; orders: number }>();
    for (const r of done) {
      for (const i of r.items) {
        if (i.available === false) continue;
        const t = top.get(i.drugBrandId) ?? { item: i, qty: 0, orders: 0 };
        t.qty += i.qty;
        t.orders += 1;
        top.set(i.drugBrandId, t);
      }
    }

    // Lost demand: shown for a medicine without it in stock, plus ordered medicines it lacked.
    let missedDemand: PharmacyDashboard['missedDemand'] = null;
    if (partner) {
      const lost = new Map<string, number>();
      for (const s of stats) {
        if (s.drugBrandId && s.missed > 0) {
          lost.set(s.drugBrandId, (lost.get(s.drugBrandId) ?? 0) + s.missed);
        }
      }
      for (const r of rows) {
        for (const i of r.items) {
          if (i.available === false) lost.set(i.drugBrandId, (lost.get(i.drugBrandId) ?? 0) + 1);
        }
      }
      missedDemand = [...lost.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .flatMap(([drugId, times]) => {
          const d = getDrugById(drugId);
          return d
            ? [{ drugId, nameEn: d.nameEn, nameBn: d.nameBn, strength: d.strength, times }]
            : [];
        })
        .slice(0, 5);
    }

    const open = await store.orders.listOpenForPharmacy(pharmacy.id);
    return {
      days,
      partner,
      waiting: open.filter((r) => r.order.status === 'REQUESTED').length,
      inProgress: open.filter((r) => isOpen(r.order.status) && r.order.status !== 'REQUESTED')
        .length,
      shown: stats.filter((s) => s.drugBrandId === '').reduce((n, s) => n + s.shown, 0),
      received: rows.length,
      completed: done.length,
      missed: rows.filter((r) => r.order.status === 'EXPIRED' && r.order.respondedAt === null)
        .length,
      declined: rows.filter((r) => r.order.status === 'DECLINED').length,
      acceptanceRate: decided.length ? Math.round((accepted.length / decided.length) * 100) : null,
      avgResponseMinutes: responseMinutes.length
        ? Math.round(responseMinutes.reduce((a, b) => a + b, 0) / responseMinutes.length)
        : null,
      sales: taka(done.reduce((n, r) => n + r.order.itemsTotalPaisa + r.order.deliveryFeePaisa, 0)),
      deliveryEarned: taka(done.reduce((n, r) => n + r.order.deliveryFeePaisa, 0)),
      customers: perCustomer.size,
      repeatCustomers: [...perCustomer.values()].filter((n) => n > 1).length,
      daily,
      topMedicines: [...top.values()]
        .sort((a, b) => b.qty - a.qty || a.item.nameEn.localeCompare(b.item.nameEn))
        .slice(0, 5)
        .map(({ item, qty, orders }) => ({
          drugId: item.drugBrandId,
          nameEn: item.nameEn,
          nameBn: item.nameBn,
          strength: item.strength,
          qty,
          orders,
        })),
      missedDemand,
    };
  }

  // ---------------------------------------------------------------- the sweep

  /** Every 5 minutes: remind slow pharmacies once, then expire what nobody answered. */
  async function sweep(): Promise<{ reminded: number; expired: number }> {
    const now = deps.now();
    let reminded = 0;
    let expired = 0;
    for (const o of await store.orders.listUnreminded(
      new Date(now.getTime() - ORDER_RULES.remindAfterMinutes * MIN),
    )) {
      const next = await store.orders.update(o.id, ['REQUESTED'], { remindedAt: now });
      const pharmacy = next ? await store.pharmacies.findById(o.pharmacyId) : null;
      if (!next || !pharmacy) continue;
      reminded++;
      await tellPharmacy(pharmacy, next, 'reminder', {
        title: 'অর্ডারের উত্তর দিন',
        body: `${next.code}: গ্রাহক অপেক্ষা করছেন।`,
        sms: `উপশম: অর্ডার ${next.code}-এর উত্তর এখনও দেননি। অ্যাপে দেখুন।`,
      });
    }
    for (const o of await store.orders.listExpired(now)) {
      const waitingForStore = o.status === 'REQUESTED';
      const sentOut = o.status === 'OUT_FOR_DELIVERY' || o.status === 'READY_FOR_PICKUP';
      const next = await store.orders.update(o.id, [o.status], {
        status: 'EXPIRED',
        closeReason: waitingForStore ? 'NO_RESPONSE' : sentOut ? 'NOT_COMPLETED' : 'NO_APPROVAL',
        closedAt: now,
        expiresAt: null,
      });
      if (!next) continue;
      expired++;
      if (sentOut) {
        // Neither side is blamed: it does not count as a failed delivery for the customer.
        const pharmacy = await store.pharmacies.findById(o.pharmacyId);
        if (pharmacy) {
          // Event names differ per side: the push idempotency key is per order and event.
          await tellPharmacy(pharmacy, next, 'not-completed-store', {
            title: 'অর্ডার বন্ধ হয়েছে',
            body: `${next.code}: ${toBnDigits(ORDER_RULES.completeWithinHours)} ঘণ্টায় কোড দেওয়া হয়নি, তাই অর্ডারটি বন্ধ হয়েছে।`,
          });
        }
        await tellCustomer(next, 'not-completed', {
          title: 'অর্ডার বন্ধ হয়েছে',
          body: `অর্ডার ${next.code} সম্পন্ন হয়নি বলে বন্ধ হয়েছে। প্রয়োজনে আবার অর্ডার করুন।`,
        });
      } else {
        await tellExpired(next, waitingForStore);
      }
    }
    if (reminded || expired) deps.log.info({ reminded, expired }, 'order sweep');
    return { reminded, expired };
  }

  // ---------------------------------------------------------------- helpers

  async function transition(
    id: string,
    from: OrderStatus[],
    patch: Parameters<DomainStore['orders']['update']>[2],
    availability?: Array<{ drugBrandId: string; available: boolean }>,
  ): Promise<OrderRecord> {
    const next = await store.orders.update(id, from, patch, availability);
    if (!next) throw new DomainError('ORDER_STATE', 409);
    return next;
  }

  const fulfilmentBn = (o: OrderRecord) =>
    o.fulfilment === 'DELIVERY' ? 'ডেলিভারি' : 'দোকান থেকে নেবেন';

  /** Push to the owner; an SMS too when the store is a partner (an Applink subscriber). */
  async function tellPharmacy(
    pharmacy: PharmacyRecord,
    order: OrderRecord,
    event: string,
    msg: { title: string; body: string; sms?: string },
  ): Promise<void> {
    const owner = pharmacy.ownerUserId;
    if (!owner) return;
    const key = `order:${order.id}:${event}`;
    const warn = deps.log.warn ?? deps.log.info;
    try {
      await deps.push({
        userId: owner,
        title: msg.title,
        body: msg.body,
        data: { type: 'ORDER', orderId: order.id },
        idempotencyKey: key,
      });
    } catch (err) {
      warn(
        { orderId: order.id, event, err: err instanceof Error ? err.message : String(err) },
        'order pharmacy push failed after commit',
      );
    }
    try {
      if (!msg.sms || !(await deps.isPremium(owner))) return;
      const sub = await deps.subscriberOf(owner);
      if (!sub || !(await deps.useSms(owner)).allowed) return;
      await deps.sendSms({
        subscriberId: sub,
        message: msg.sms,
        purpose: 'ORDER',
        idempotencyKey: key,
      });
    } catch (err) {
      warn(
        { orderId: order.id, event, err: err instanceof Error ? err.message : String(err) },
        'order pharmacy sms failed after commit',
      );
    }
  }

  /** Push to the customer; an SMS too for some steps, when they have an Applink number. */
  async function tellCustomer(
    order: OrderRecord,
    event: string,
    msg: { title: string; body: string },
    sms?: string,
  ): Promise<void> {
    const user = order.customerUserId;
    if (!user) return;
    const key = `order:${order.id}:${event}`;
    const warn = deps.log.warn ?? deps.log.info;
    try {
      await deps.push({
        userId: user,
        title: msg.title,
        body: msg.body,
        data: { type: 'ORDER', orderId: order.id },
        idempotencyKey: key,
      });
    } catch (err) {
      warn(
        { orderId: order.id, event, err: err instanceof Error ? err.message : String(err) },
        'order customer push failed after commit',
      );
    }
    try {
      if (!sms) return;
      const sub = await deps.subscriberOf(user);
      if (!sub || !(await deps.useSms(user)).allowed) return;
      await deps.sendSms({
        subscriberId: sub,
        message: sms,
        purpose: 'ORDER',
        idempotencyKey: key,
      });
    } catch (err) {
      warn(
        { orderId: order.id, event, err: err instanceof Error ? err.message : String(err) },
        'order customer sms failed after commit',
      );
    }
  }

  function base(order: OrderRecord, items: OrderItemRecord[]) {
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      fulfilment: order.fulfilment,
      items: items.map((i) => ({
        drugId: i.drugBrandId,
        nameEn: i.nameEn,
        nameBn: i.nameBn,
        strength: i.strength,
        form: i.form,
        unitPrice: taka(i.unitPricePaisa),
        qty: i.qty,
        lineTotal: taka(i.unitPricePaisa * i.qty),
        available: i.available,
      })),
      itemsTotal: taka(order.itemsTotalPaisa),
      deliveryFee: taka(order.deliveryFeePaisa),
      total: taka(order.itemsTotalPaisa + order.deliveryFeePaisa),
      distanceKm: order.distanceKm,
      address: order.address,
      note: order.note,
      closeReason: order.closeReason,
      createdAt: iso(order.createdAt)!,
      expiresAt: iso(order.expiresAt),
      respondedAt: iso(order.respondedAt),
      dispatchedAt: iso(order.dispatchedAt),
      closedAt: iso(order.closedAt),
    };
  }

  function customerView(
    order: OrderRecord,
    items: OrderItemRecord[],
    pharmacy: PharmacyRecord | null,
  ): CustomerOrder {
    return {
      ...base(order, items),
      pharmacy: {
        id: order.pharmacyId,
        name: pharmacy?.name ?? '',
        address: pharmacy?.address ?? '',
        phone: pharmacy?.phone ?? '',
      },
      handoverCode: isOpen(order.status) ? order.handoverCode : null,
    };
  }

  async function pharmacyView(
    order: OrderRecord,
    items: OrderItemRecord[],
  ): Promise<PharmacyOrder> {
    const hidden =
      order.closedAt !== null &&
      deps.now().getTime() - order.closedAt.getTime() > ORDER_RULES.contactHiddenAfterDays * DAY;
    let prescription: PharmacyOrder['prescription'] = null;
    if (order.prescriptionId && !hidden) {
      const rx = await store.prescriptions.findById(order.prescriptionId);
      if (rx) {
        prescription = (await store.items.confirmedForProfile(rx.profileId, new Date(0)))
          .filter((r) => r.item.prescriptionId === rx.id)
          .sort((a, b) => a.item.position - b.item.position)
          .map(({ item }) => ({
            brandName: item.brandName,
            strength: item.strength,
            pattern: item.parsedPattern,
            durationDays: item.durationDays,
          }));
      }
    }
    return {
      ...base(order, items),
      address: hidden ? null : order.address,
      note: hidden ? null : order.note,
      contactName: hidden ? null : order.contactName,
      contactPhone:
        hidden || !order.contactPhoneEnc ? null : deps.decryptPhone(order.contactPhoneEnc),
      lat: hidden ? null : order.lat,
      lng: hidden ? null : order.lng,
      prescription,
    };
  }

  return {
    quote,
    attachable,
    create,
    listMine,
    getMine,
    approve,
    cancel,
    listForStore,
    getForStore,
    respond,
    decline,
    dispatch,
    complete,
    fail,
    dashboard,
    sweep,
  };
}

export type OrderService = ReturnType<typeof createOrderService>;
