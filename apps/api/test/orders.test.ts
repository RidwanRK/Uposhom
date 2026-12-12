import { describe, expect, it, vi } from 'vitest';
import {
  attachablePrescriptionsResponse,
  customerOrder,
  customerOrdersResponse,
  myPharmacyResponse,
  orderQuoteResponse,
  pharmacyDashboard,
  pharmacyOrder,
  pharmacyOrdersResponse,
  type ConfirmItem,
} from '@uposhom/shared';
import { createMemoryDomainStore } from '../src/domain/memory.js';
import { DEFAULT_DELIVERY, deliveryFeePaisa, deliveryRates } from '../src/domain/orders.js';
import type { PushMessage, PushSender } from '../src/domain/push.js';
import { settle, SUB } from './platform.js';
import { domainHarness } from './domain-harness.js';

const MIN = 60_000;
const SHOP = { lat: 23.8069, lng: 90.3687 }; // Mirpur 10
const HOME = { lat: 23.8204, lng: 90.3687 }; // about 1.5 km north: ৳30 + 2 × ৳10
const FAR = { lat: 23.8759, lng: 90.3795 }; // Uttara, about 7.7 km

// From data/dgda-drugs.json: Napa 500 mg is ৳1.20 a tablet, Seclo 20 mg ৳6 a capsule.
const NAPA = 'dgda-napa-500';
const SECLO = 'dgda-seclo-20';
/** Afatin: the catalogue has no price for it. */
const UNPRICED = 'dgda-mx-31295';
const ITEMS = [
  { drugId: NAPA, qty: 10 },
  { drugId: SECLO, qty: 30 },
];

const DELIVERY = {
  pharmacyId: '',
  items: ITEMS,
  fulfilment: 'DELIVERY' as const,
  contactName: 'Rahim',
  contactPhone: '+8801712345678',
  address: 'House 3, Road 7, Mirpur 11',
  ...HOME,
};

async function setup() {
  const store = createMemoryDomainStore();
  const pushed: PushMessage[] = [];
  const push: PushSender = {
    async send(m) {
      pushed.push(...m);
      return m.map(() => ({ ok: true }) as const);
    },
  };
  const h = await domainHarness({ store, push });
  const customer = await h.addUser(SUB);
  const owner = await h.addUser('tel:8801744444444', {
    msisdn: '8801744444444',
    accountType: 'PHARMACY',
  });
  await h.api(owner, 'PUT', '/pharmacies/me/profile', {
    name: 'Shanti Pharmacy',
    address: 'Road 2, Mirpur 10, Dhaka',
    phone: '01744444444',
    openingHours: '9am - 11pm',
    ...SHOP,
  });
  await h.api(owner, 'PUT', `/pharmacies/me/stock/${NAPA}`, { status: 'IN_STOCK' });
  await h.api(customer, 'POST', '/devices', { expoPushToken: 'ExpoPushToken[customer000001]' });
  await h.api(owner, 'POST', '/devices', { expoPushToken: 'ExpoPushToken[pharmacy000001]' });
  const pharmacyId = (await store.pharmacies.findByOwner(owner.id))!.id;

  const place = async (over: Record<string, unknown> = {}, who = customer) =>
    h.api(who, 'POST', '/orders', { ...DELIVERY, pharmacyId, ...over });
  const asStore = async (path: string, body?: object) =>
    h.api(owner, path.startsWith('GET ') ? 'GET' : 'POST', path.replace(/^(GET|POST) /, ''), body);
  const pushesTo = (token: string) =>
    pushed.filter((p) => p.to.includes(token)).map((p) => p.title);
  return { h, store, customer, owner, pharmacyId, place, asStore, pushesTo };
}

describe('delivery charge', () => {
  it('is base plus per km for each started km, from the rates in config', () => {
    expect(deliveryFeePaisa(0.2, DEFAULT_DELIVERY)).toBe(4000);
    expect(deliveryFeePaisa(1, DEFAULT_DELIVERY)).toBe(4000);
    expect(deliveryFeePaisa(1.01, DEFAULT_DELIVERY)).toBe(5000);
    expect(deliveryFeePaisa(4.6, DEFAULT_DELIVERY)).toBe(8000);
    expect(deliveryRates({})).toEqual(DEFAULT_DELIVERY);
    expect(
      deliveryRates({ DELIVERY_BASE_FEE: '25.50', DELIVERY_PER_KM_FEE: '8', DELIVERY_MAX_KM: 3 }),
    ).toEqual({ baseFeePaisa: 2550, perKmPaisa: 800, maxKm: 3 });
  });
});

describe('quote', () => {
  it('prices the medicines from the catalogue and lists the stores that can deliver', async () => {
    const t = await setup();
    const q = orderQuoteResponse.parse(
      (
        await t.h.api(t.customer, 'POST', '/orders/quote', {
          items: ITEMS,
          fulfilment: 'DELIVERY',
          ...HOME,
        })
      ).json(),
    );
    expect(q.lines).toEqual([
      expect.objectContaining({ drugId: NAPA, unitPrice: 1.2, qty: 10, lineTotal: 12 }),
      expect.objectContaining({ drugId: SECLO, unitPrice: 6, qty: 30, lineTotal: 180 }),
    ]);
    expect(q.itemsTotal).toBe(192);
    // Only stores with an owner take orders: the seeded partner list is not among them.
    expect(q.stores).toEqual([
      expect.objectContaining({
        pharmacyId: t.pharmacyId,
        inStockCount: 1,
        itemCount: 2,
        deliveryFee: 50,
        total: 242,
        isPartner: false,
      }),
    ]);

    const far = orderQuoteResponse.parse(
      (
        await t.h.api(t.customer, 'POST', '/orders/quote', {
          items: ITEMS,
          fulfilment: 'DELIVERY',
          ...FAR,
        })
      ).json(),
    );
    expect(far.stores).toEqual([]);
    const pickup = orderQuoteResponse.parse(
      (
        await t.h.api(t.customer, 'POST', '/orders/quote', {
          items: ITEMS,
          fulfilment: 'PICKUP',
          ...FAR,
        })
      ).json(),
    );
    expect(pickup.stores[0]).toMatchObject({ deliveryFee: null, total: 192 });
    await t.h.app.close();
  });

  it('lists only stores that have some of the medicines, those with all of them first', async () => {
    const t = await setup();
    const shop = async (sub: string, name: string, stock: Record<string, string>) => {
      const who = await t.h.addUser(`tel:${sub}`, { msisdn: sub, accountType: 'PHARMACY' });
      await t.h.api(who, 'PUT', '/pharmacies/me/profile', {
        name,
        address: 'Mirpur',
        phone: '01755555555',
        openingHours: '',
        ...SHOP,
      });
      for (const [id, status] of Object.entries(stock)) {
        await t.h.api(who, 'PUT', `/pharmacies/me/stock/${id}`, { status });
      }
      return (await t.store.pharmacies.findByOwner(who.id))!.id;
    };
    await shop('8801755555551', 'Has both', { [NAPA]: 'IN_STOCK', [SECLO]: 'IN_STOCK' });
    const out = await shop('8801755555552', 'Marked out', { [NAPA]: 'OUT_OF_STOCK' });
    const empty = await shop('8801755555553', 'Nothing listed', {});

    const q = orderQuoteResponse.parse(
      (
        await t.h.api(t.customer, 'POST', '/orders/quote', {
          items: ITEMS,
          fulfilment: 'DELIVERY',
          ...HOME,
        })
      ).json(),
    );
    expect(q.stores.map((s) => [s.name, s.inStockCount])).toEqual([
      ['Has both', 2],
      ['Shanti Pharmacy', 1],
    ]);
    for (const pharmacyId of [out, empty]) {
      const res = await t.place({ pharmacyId });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { message: 'NOT_IN_STOCK' } });
      // Its dashboard still learns what customers wanted, without counting it as shown.
      const stats = await t.store.pharmacyStats.since(pharmacyId, '2026-01-01');
      expect(stats.map((s) => [s.drugBrandId, s.shown, s.missed]).sort()).toEqual(
        [
          [NAPA, 0, 1],
          [SECLO, 0, 1],
        ].sort(),
      );
    }
    await t.h.app.close();
  });

  it('refuses unknown, unpriced and repeated medicines, and delivery without a location', async () => {
    const t = await setup();
    const quote = (body: object) =>
      t.h.api(t.customer, 'POST', '/orders/quote', { fulfilment: 'PICKUP', ...body });
    expect((await quote({ items: [{ drugId: 'nope', qty: 1 }] })).statusCode).toBe(404);
    expect((await quote({ items: [{ drugId: UNPRICED, qty: 1 }] })).json()).toMatchObject({
      error: { code: 'INVALID_INPUT', message: 'NO_PRICE' },
    });
    expect(
      (
        await quote({
          items: [
            { drugId: NAPA, qty: 1 },
            { drugId: NAPA, qty: 2 },
          ],
        })
      ).json(),
    ).toMatchObject({ error: { message: 'DUPLICATE_ITEM' } });
    expect((await quote({ items: ITEMS, fulfilment: 'DELIVERY' })).json().error.message).toBe(
      'LOCATION',
    );
    await t.h.app.close();
  });
});

describe('an order, start to finish', () => {
  it('delivery: the store lacks one medicine, the customer takes the rest, the code closes it', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.subscriptions, 'isPremium').mockImplementation(
      async (u) => u.id === t.owner.id,
    );
    const placed = await t.place();
    expect(placed.statusCode).toBe(201);
    const order = customerOrder.parse(placed.json());
    expect(order).toMatchObject({
      status: 'REQUESTED',
      itemsTotal: 192,
      deliveryFee: 50,
      total: 242,
      distanceKm: 1.5,
      pharmacy: { id: t.pharmacyId, name: 'Shanti Pharmacy', phone: '01744444444' },
    });
    expect(order.handoverCode).toMatch(/^\d{4}$/);
    expect(order.code).toMatch(/^[A-Z2-9]{6}$/);
    await settle(t.h);
    expect(t.pushesTo('pharmacy000001')).toEqual(['নতুন অর্ডার']);
    // A partner store also gets an SMS.
    expect(t.h.applink.sendSms.mock.calls.map((c) => (c as unknown as [string])[0])).toContain(
      'tel:8801744444444',
    );

    // The pharmacy sees the customer's contact, decrypted, and never the code.
    const seen = pharmacyOrdersResponse.parse(
      (await t.asStore('GET /pharmacies/me/orders')).json(),
    );
    expect(seen.orders[0]).toMatchObject({
      id: order.id,
      contactName: 'Rahim',
      contactPhone: '01712345678',
      address: 'House 3, Road 7, Mirpur 11',
      prescription: null,
    });
    expect(seen.orders[0]).not.toHaveProperty('handoverCode');

    // Missing items or extra ones are refused; then it lacks Seclo.
    expect(
      (
        await t.asStore(`POST /pharmacies/me/orders/${order.id}/respond`, {
          items: [{ drugId: NAPA, available: true }],
        })
      ).statusCode,
    ).toBe(400);
    const answered = pharmacyOrder.parse(
      (
        await t.asStore(`POST /pharmacies/me/orders/${order.id}/respond`, {
          items: [
            { drugId: NAPA, available: true },
            { drugId: SECLO, available: false },
          ],
        })
      ).json(),
    );
    expect(answered).toMatchObject({ status: 'AWAITING_CUSTOMER', itemsTotal: 12, total: 62 });
    expect(answered.items.map((i) => i.available)).toEqual([true, false]);
    // A second answer is too late.
    expect(
      (
        await t.asStore(`POST /pharmacies/me/orders/${order.id}/respond`, {
          items: [
            { drugId: NAPA, available: true },
            { drugId: SECLO, available: true },
          ],
        })
      ).json().error.code,
    ).toBe('ORDER_STATE');
    // The answer updated the store's stock in search.
    const stock = myPharmacyResponse.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me')).json(),
    );
    expect(stock.stock.find((s) => s.drugId === SECLO)?.status).toBe('OUT_OF_STOCK');

    const approved = customerOrder.parse(
      (await t.h.api(t.customer, 'POST', `/orders/${order.id}/approve`)).json(),
    );
    expect(approved).toMatchObject({ status: 'ACCEPTED', total: 62 });
    expect((await t.asStore(`POST /pharmacies/me/orders/${order.id}/dispatch`)).json().status).toBe(
      'OUT_FOR_DELIVERY',
    );
    // Too late to cancel once it has left.
    expect((await t.h.api(t.customer, 'POST', `/orders/${order.id}/cancel`)).statusCode).toBe(409);

    const wrong = order.handoverCode === '0000' ? '1111' : '0000';
    const bad = await t.asStore(`POST /pharmacies/me/orders/${order.id}/complete`, { code: wrong });
    expect(bad.json()).toMatchObject({
      error: { code: 'INVALID_CODE', details: { attemptsLeft: 4 } },
    });
    const done = await t.asStore(`POST /pharmacies/me/orders/${order.id}/complete`, {
      code: order.handoverCode,
    });
    expect(done.json().status).toBe('DELIVERED');

    const after = customerOrder.parse(
      (await t.h.api(t.customer, 'GET', `/orders/${order.id}`)).json(),
    );
    expect(after).toMatchObject({ status: 'DELIVERED', handoverCode: null });
    expect(after.closedAt).not.toBeNull();
    await settle(t.h);
    expect(t.pushesTo('customer000001')).toEqual(['কিছু ওষুধ নেই', 'অর্ডার পথে আছে', 'অর্ডার সম্পন্ন']);
    await t.h.app.close();
  });

  it('pickup: free, ready at the counter, collected with the code', async () => {
    const t = await setup();
    const order = customerOrder.parse(
      (
        await t.place({
          fulfilment: 'PICKUP',
          address: undefined,
          lat: undefined,
          lng: undefined,
          note: 'Will come after Asr',
        })
      ).json(),
    );
    expect(order).toMatchObject({ deliveryFee: 0, total: 192, distanceKm: null, address: null });
    await t.asStore(`POST /pharmacies/me/orders/${order.id}/respond`, {
      items: ITEMS.map((i) => ({ drugId: i.drugId, available: true })),
    });
    expect((await t.asStore(`POST /pharmacies/me/orders/${order.id}/dispatch`)).json().status).toBe(
      'READY_FOR_PICKUP',
    );
    const done = await t.asStore(`POST /pharmacies/me/orders/${order.id}/complete`, {
      code: order.handoverCode,
    });
    expect(done.json()).toMatchObject({ status: 'COLLECTED', note: 'Will come after Asr' });
    await t.h.app.close();
  });

  it('nothing in stock is a decline, and the customer may cancel before dispatch', async () => {
    const t = await setup();
    const a = customerOrder.parse((await t.place()).json());
    const declined = await t.asStore(`POST /pharmacies/me/orders/${a.id}/respond`, {
      items: ITEMS.map((i) => ({ drugId: i.drugId, available: false })),
    });
    expect(declined.json()).toMatchObject({ status: 'DECLINED', closeReason: 'OUT_OF_STOCK' });

    t.h.clock.now = new Date(t.h.clock.now.getTime() + MIN);
    // That answer emptied the shelf: no more orders until the store has one of them again.
    expect((await t.place()).json()).toMatchObject({ error: { message: 'NOT_IN_STOCK' } });
    await t.h.api(t.owner, 'PUT', `/pharmacies/me/stock/${NAPA}`, { status: 'IN_STOCK' });
    const b = customerOrder.parse((await t.place()).json());
    const cancelled = customerOrder.parse(
      (await t.h.api(t.customer, 'POST', `/orders/${b.id}/cancel`)).json(),
    );
    expect(cancelled).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'CUSTOMER',
      handoverCode: null,
    });
    expect(
      customerOrdersResponse
        .parse((await t.h.api(t.customer, 'GET', '/orders')).json())
        .orders.map((o) => o.id),
    ).toEqual([b.id, a.id]);
    await t.h.app.close();
  });
});

describe('who may do what', () => {
  it('only the customer and that store see an order; a pharmacy cannot order', async () => {
    const t = await setup();
    const order = customerOrder.parse((await t.place()).json());
    const stranger = await t.h.addUser('tel:8801788888888', { msisdn: '8801788888888' });
    const otherShop = await t.h.addUser('tel:8801799999999', {
      msisdn: '8801799999999',
      accountType: 'PHARMACY',
    });
    await t.h.api(otherShop, 'GET', '/pharmacies/me');

    expect((await t.h.api(stranger, 'GET', `/orders/${order.id}`)).statusCode).toBe(404);
    expect((await t.h.api(otherShop, 'GET', `/pharmacies/me/orders/${order.id}`)).statusCode).toBe(
      404,
    );
    expect(
      (await t.h.api(otherShop, 'POST', `/pharmacies/me/orders/${order.id}/dispatch`)).statusCode,
    ).toBe(404);
    // A pharmacy account has no /orders (the guard), a customer has no store.
    expect((await t.place({}, t.owner)).statusCode).toBe(403);
    expect((await t.h.api(t.customer, 'GET', '/pharmacies/me/orders')).statusCode).toBe(403);
    await t.h.app.close();
  });

  it('a store with no pin can only be collected from, and a store far away cannot deliver', async () => {
    const t = await setup();
    expect((await t.place({ ...FAR })).json()).toMatchObject({ error: { message: 'TOO_FAR' } });
    expect((await t.place({ address: '' })).json()).toMatchObject({
      error: { message: 'ADDRESS' },
    });
    expect((await t.place({ pharmacyId: 'phm_nope' })).statusCode).toBe(404);
    expect((await t.place({ contactPhone: '12345' })).statusCode).toBe(400);
    await t.h.app.close();
  });

  it('two open orders at most, and failed deliveries at two stores pause ordering', async () => {
    const t = await setup();
    const first = customerOrder.parse((await t.place()).json());
    const second = customerOrder.parse((await t.place()).json());
    expect((await t.place()).json()).toMatchObject({
      error: { code: 'LIMIT_REACHED', message: 'OPEN_ORDERS' },
    });
    const failAt = async (
      who: typeof t.owner,
      id: string,
      reason: 'CUSTOMER_UNREACHABLE' | 'OTHER' = 'CUSTOMER_UNREACHABLE',
    ) => {
      await t.h.api(who, 'POST', `/pharmacies/me/orders/${id}/respond`, {
        items: ITEMS.map((i) => ({ drugId: i.drugId, available: true })),
      });
      await t.h.api(who, 'POST', `/pharmacies/me/orders/${id}/dispatch`);
      return t.h.api(who, 'POST', `/pharmacies/me/orders/${id}/fail`, { reason });
    };
    for (const o of [first, second]) {
      expect((await failAt(t.owner, o.id)).json()).toMatchObject({
        status: 'FAILED',
        closeReason: 'CUSTOMER_UNREACHABLE',
      });
    }
    // One store alone cannot pause a customer, however many times it marks them failed.
    const third = customerOrder.parse((await t.place()).json());
    expect(third.status).toBe('REQUESTED');

    // A second store: its "other reason" is not held against the customer...
    const other = await t.h.addUser('tel:8801755555555', {
      msisdn: '8801755555555',
      accountType: 'PHARMACY',
    });
    await t.h.api(other, 'PUT', '/pharmacies/me/profile', {
      name: 'Nirapod Pharmacy',
      address: 'Road 5, Mirpur 10, Dhaka',
      phone: '01755555555',
      openingHours: '9am - 11pm',
      ...SHOP,
    });
    const otherId = (await t.store.pharmacies.findByOwner(other.id))!.id;
    await t.h.api(other, 'PUT', `/pharmacies/me/stock/${NAPA}`, { status: 'IN_STOCK' });
    const atOther = customerOrder.parse((await t.place({ pharmacyId: otherId })).json());
    await failAt(other, atOther.id, 'OTHER');
    expect((await t.place()).statusCode).toBe(201);

    // ...but a customer's failure at a second store is.
    await t.h.api(t.customer, 'POST', `/orders/${third.id}/cancel`);
    const again = customerOrder.parse((await t.place({ pharmacyId: otherId })).json());
    await failAt(other, again.id);
    expect((await t.place()).json()).toMatchObject({
      error: { code: 'FORBIDDEN', message: 'ORDERING_PAUSED' },
    });
    await t.h.app.close();
  });

  it('five wrong codes pause code entry for 15 minutes, then the right code works', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/respond`, {
      items: ITEMS.map((i) => ({ drugId: i.drugId, available: true })),
    });
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/dispatch`);
    const wrong = o.handoverCode === '0000' ? '1111' : '0000';
    for (let i = 0; i < 4; i++) {
      await t.asStore(`POST /pharmacies/me/orders/${o.id}/complete`, { code: wrong });
    }
    const fifth = await t.asStore(`POST /pharmacies/me/orders/${o.id}/complete`, { code: wrong });
    expect(fifth.json()).toMatchObject({
      error: { code: 'INVALID_CODE', details: { attemptsLeft: 0, retryAfterMinutes: 15 } },
    });
    const locked = await t.asStore(`POST /pharmacies/me/orders/${o.id}/complete`, {
      code: o.handoverCode,
    });
    expect(locked.statusCode).toBe(429);
    expect(locked.json()).toMatchObject({ error: { details: { retryAfterMinutes: 15 } } });

    t.h.clock.now = new Date(t.h.clock.now.getTime() + 16 * MIN);
    // The count starts over: one more wrong code leaves four tries, and the right code completes.
    const retry = await t.asStore(`POST /pharmacies/me/orders/${o.id}/complete`, { code: wrong });
    expect(retry.json()).toMatchObject({ error: { details: { attemptsLeft: 4 } } });
    const done = await t.asStore(`POST /pharmacies/me/orders/${o.id}/complete`, {
      code: o.handoverCode,
    });
    expect(done.json()).toMatchObject({ status: 'DELIVERED', expiresAt: null });
    await t.h.app.close();
  });

  it('the store phone must be a real number customers can call', async () => {
    const t = await setup();
    const save = (phone: string) =>
      t.h.api(t.owner, 'PUT', '/pharmacies/me/profile', {
        name: 'Shanti Pharmacy',
        address: 'Road 2, Mirpur 10, Dhaka',
        phone,
        openingHours: '9am - 11pm',
        ...SHOP,
      });
    expect((await save('12')).json()).toMatchObject({
      error: { code: 'INVALID_INPUT', message: 'PHONE' },
    });
    expect((await save('017-1234')).statusCode).toBe(400);
    for (const ok of ['01744444444', '+880 1744-444444', '০১৭৪৪৪৪৪৪৪৪', '02-9876543', '']) {
      expect((await save(ok)).statusCode).toBe(200);
    }
    await t.h.app.close();
  });
});

describe('the sweep', () => {
  it('reminds a slow store once at 15 minutes and expires the order at 30', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    const start = t.h.clock.now.getTime();

    t.h.clock.now = new Date(start + 10 * MIN);
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 0, expired: 0 });
    t.h.clock.now = new Date(start + 16 * MIN);
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 1, expired: 0 });
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 0, expired: 0 });
    t.h.clock.now = new Date(start + 31 * MIN);
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 0, expired: 1 });

    const after = customerOrder.parse((await t.h.api(t.customer, 'GET', `/orders/${o.id}`)).json());
    expect(after).toMatchObject({ status: 'EXPIRED', closeReason: 'NO_RESPONSE' });
    await settle(t.h);
    expect(t.pushesTo('pharmacy000001')).toEqual(['নতুন অর্ডার', 'অর্ডারের উত্তর দিন']);
    expect(t.pushesTo('customer000001')).toEqual(['ফার্মেসি উত্তর দেয়নি']);
    await t.h.app.close();
  });

  it('a smaller order the customer never approves expires after two hours', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: false },
      ],
    });
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 121 * MIN);
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 0, expired: 1 });
    const after = customerOrder.parse((await t.h.api(t.customer, 'GET', `/orders/${o.id}`)).json());
    expect(after).toMatchObject({ status: 'EXPIRED', closeReason: 'NO_APPROVAL' });
    await t.h.app.close();
  });

  it('an order sent out and never completed closes after 48 hours, without blaming the customer', async () => {
    const t = await setup();
    const sentOut: string[] = [];
    for (let i = 0; i < 2; i++) {
      const o = customerOrder.parse((await t.place()).json());
      await t.asStore(`POST /pharmacies/me/orders/${o.id}/respond`, {
        items: ITEMS.map((x) => ({ drugId: x.drugId, available: true })),
      });
      const out = pharmacyOrder.parse(
        (await t.asStore(`POST /pharmacies/me/orders/${o.id}/dispatch`)).json(),
      );
      expect(out.expiresAt).not.toBeNull();
      sentOut.push(o.id);
    }
    // Both open orders are out: the customer cannot order (or cancel) for now.
    expect((await t.place()).statusCode).toBe(409);
    expect((await t.h.api(t.customer, 'POST', `/orders/${sentOut[0]}/cancel`)).statusCode).toBe(
      409,
    );

    t.h.clock.now = new Date(t.h.clock.now.getTime() + 47 * 60 * MIN);
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 0, expired: 0 });
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 2 * 60 * MIN);
    expect(await t.h.app.orders.sweep()).toEqual({ reminded: 0, expired: 2 });

    const after = customerOrder.parse(
      (await t.h.api(t.customer, 'GET', `/orders/${sentOut[0]}`)).json(),
    );
    expect(after).toMatchObject({ status: 'EXPIRED', closeReason: 'NOT_COMPLETED' });
    // Not a failed delivery: the customer can order again at once.
    expect((await t.place()).statusCode).toBe(201);
    await settle(t.h);
    expect(t.pushesTo('customer000001')).toContain('অর্ডার বন্ধ হয়েছে');
    expect(t.pushesTo('pharmacy000001')).toContain('অর্ডার বন্ধ হয়েছে');
    await t.h.app.close();
  });

  it('a store answering too late expires the order and still tells the customer', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 31 * MIN);
    const late = await t.asStore(`POST /pharmacies/me/orders/${o.id}/decline`, {
      reason: 'CLOSED',
    });
    expect(late.statusCode).toBe(409);
    const after = customerOrder.parse((await t.h.api(t.customer, 'GET', `/orders/${o.id}`)).json());
    expect(after).toMatchObject({ status: 'EXPIRED', closeReason: 'NO_RESPONSE' });
    await settle(t.h);
    expect(t.pushesTo('customer000001')).toEqual(['ফার্মেসি উত্তর দেয়নি']);
    await t.h.app.close();
  });
});

describe('privacy', () => {
  const RX: ConfirmItem = {
    brandName: 'Amlocard',
    dosageStrength: '5mg',
    form: 'Tablet',
    parsedPattern: '1+0+0',
    mealRelation: 'PC',
    durationDays: 30,
    isCritical: false,
  };

  it('an attached prescription is shown to the store; only the customer’s own may be attached', async () => {
    const t = await setup();
    const self = (await t.h.api(t.customer, 'GET', '/circles')).json().profiles[0];
    const confirmed = await t.h.prescribe(t.customer, {
      profileId: self.id,
      items: [RX],
    });
    const prescriptionId = confirmed.json().prescriptionId as string;
    expect(prescriptionId).toBeTruthy();

    const stranger = await t.h.addUser('tel:8801788888888', { msisdn: '8801788888888' });
    expect((await t.place({ prescriptionId }, stranger)).statusCode).toBe(404);

    // The customer can pick it from their own list; a stranger's list is empty.
    const mine = attachablePrescriptionsResponse.parse(
      (await t.h.api(t.customer, 'GET', '/orders/prescriptions')).json(),
    );
    expect(mine.prescriptions).toEqual([
      expect.objectContaining({
        id: prescriptionId,
        items: [{ brandName: 'Amlocard', strength: '5mg' }],
      }),
    ]);
    expect((await t.h.api(stranger, 'GET', '/orders/prescriptions')).json()).toEqual({
      prescriptions: [],
    });

    const o = customerOrder.parse((await t.place({ prescriptionId })).json());
    const seen = pharmacyOrder.parse((await t.asStore(`GET /pharmacies/me/orders/${o.id}`)).json());
    expect(seen.prescription).toEqual([
      { brandName: 'Amlocard', strength: '5mg', pattern: '1+0+0', durationDays: 30 },
    ]);
    await t.h.app.close();
  });

  it('the contact is hidden a week after the order ends, and erased with the customer', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    await t.h.api(t.customer, 'POST', `/orders/${o.id}/cancel`);
    const view = async () =>
      pharmacyOrder.parse((await t.asStore(`GET /pharmacies/me/orders/${o.id}`)).json());
    expect((await view()).contactPhone).toBe('01712345678');

    t.h.clock.now = new Date(t.h.clock.now.getTime() + 8 * 24 * 60 * MIN);
    expect(await view()).toMatchObject({ contactName: null, contactPhone: null, address: null });

    const p = customerOrder.parse((await t.place()).json());
    await t.store.eraseUser(t.customer.id);
    const erased = pharmacyOrder.parse(
      (await t.asStore(`GET /pharmacies/me/orders/${p.id}`)).json(),
    );
    expect(erased).toMatchObject({ contactName: null, contactPhone: null, address: null });
    // The store still knows what was ordered.
    expect(erased.items).toHaveLength(2);
    await t.h.app.close();
  });
});

describe('the dashboard', () => {
  it('counts what Uposhom brought the store, and shows lost demand to partners', async () => {
    const t = await setup();
    const premium = vi.spyOn(t.h.app.services.subscriptions, 'isPremium').mockResolvedValue(false);
    const view = async (days = 7) =>
      pharmacyDashboard.parse(
        (await t.h.api(t.owner, 'GET', `/pharmacies/me/dashboard?days=${days}`)).json(),
      );

    const empty = await view();
    expect(empty).toMatchObject({
      days: 7,
      partner: false,
      shown: 0,
      received: 0,
      acceptanceRate: null,
      avgResponseMinutes: null,
      missedDemand: null,
    });
    expect(empty.daily).toHaveLength(7);

    // Customers see the store once, in the picker. A search for Seclo, which it does not have,
    // leaves it out, but still counts as lost demand below.
    await t.h.api(t.customer, 'GET', `/pharmacies?lat=${HOME.lat}&lng=${HOME.lng}&drugId=${SECLO}`);
    await t.h.api(t.customer, 'POST', '/orders/quote', {
      items: ITEMS,
      fulfilment: 'DELIVERY',
      ...HOME,
    });

    // One delivered after 4 minutes, one never answered.
    const a = customerOrder.parse((await t.place()).json());
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 4 * MIN);
    await t.asStore(`POST /pharmacies/me/orders/${a.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: false },
      ],
    });
    await t.h.api(t.customer, 'POST', `/orders/${a.id}/approve`);
    await t.asStore(`POST /pharmacies/me/orders/${a.id}/dispatch`);
    await t.asStore(`POST /pharmacies/me/orders/${a.id}/complete`, { code: a.handoverCode });
    const b = customerOrder.parse((await t.place()).json());
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 31 * MIN);
    await t.h.app.orders.sweep();

    const d = await view();
    expect(d).toMatchObject({
      shown: 1,
      received: 2,
      completed: 1,
      missed: 1,
      declined: 0,
      acceptanceRate: 50,
      avgResponseMinutes: 4,
      sales: 62, // 10 × ৳1.20 + ৳50 delivery
      deliveryEarned: 50,
      customers: 1,
      repeatCustomers: 0,
      waiting: 0,
      inProgress: 0,
      missedDemand: null,
    });
    expect(d.topMedicines).toEqual([expect.objectContaining({ drugId: NAPA, qty: 10, orders: 1 })]);
    expect(d.daily.at(-1)).toMatchObject({ received: 2, completed: 1 });
    expect(b.id).toBeTruthy();

    // A partner sees the medicines customers wanted that it lacked.
    premium.mockResolvedValue(true);
    const p = await view(30);
    expect(p.days).toBe(30);
    expect(p.missedDemand?.[0]).toMatchObject({ drugId: SECLO });
    expect(p.missedDemand?.[0]?.times).toBeGreaterThanOrEqual(3);

    // Only a Pharmacy account has one; other periods are refused.
    expect((await t.h.api(t.customer, 'GET', '/pharmacies/me/dashboard')).statusCode).toBe(403);
    expect((await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard?days=12')).statusCode).toBe(
      400,
    );
    await t.h.app.close();
  });

  it('handles brand-new pharmacy first-login requests sequentially and concurrently without 404 or 500', async () => {
    const store = createMemoryDomainStore();
    const h = await domainHarness({ store });
    const freshOwner = await h.addUser('tel:8801755555555', {
      msisdn: '8801755555555',
      accountType: 'PHARMACY',
    });

    // Simulate Dashboard mounting before GET /pharmacies/me has ever created the store row:
    // dashboard, orders, and /pharmacies/me all fire in parallel.
    const [dashRes, ordersRes, meRes] = await Promise.all([
      h.api(freshOwner, 'GET', '/pharmacies/me/dashboard'),
      h.api(freshOwner, 'GET', '/pharmacies/me/orders'),
      h.api(freshOwner, 'GET', '/pharmacies/me'),
    ]);

    expect(dashRes.statusCode).toBe(200);
    expect(ordersRes.statusCode).toBe(200);
    expect(meRes.statusCode).toBe(200);
    expect(pharmacyDashboard.parse(dashRes.json())).toMatchObject({
      received: 0,
      completed: 0,
      waiting: 0,
      inProgress: 0,
    });
    expect(pharmacyOrdersResponse.parse(ordersRes.json()).orders).toEqual([]);
    expect(myPharmacyResponse.parse(meRes.json()).profile.name).toBe('');
    expect(
      (await store.pharmacies.list()).filter((p) => p.ownerUserId === freshOwner.id),
    ).toHaveLength(1);

    // Also verify a brand-new owner calling dashboard alone (never calling /pharmacies/me) gets 200.
    const secondOwner = await h.addUser('tel:8801766666666', {
      msisdn: '8801766666666',
      accountType: 'PHARMACY',
    });
    const soloDash = await h.api(secondOwner, 'GET', '/pharmacies/me/dashboard');
    expect(soloDash.statusCode).toBe(200);
    expect(pharmacyDashboard.parse(soloDash.json()).received).toBe(0);

    await h.app.close();
  });

  it('does not inflate shown or missedDemand when a customer adjusts quantities in checkout', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.subscriptions, 'isPremium').mockResolvedValue(true);

    // Simulate tapping + multiple times on quantity within 5 minutes
    for (const qty of [10, 11, 12, 13, 14]) {
      const res = await t.h.api(t.customer, 'POST', '/orders/quote', {
        items: [
          { drugId: NAPA, qty },
          { drugId: SECLO, qty: 20 },
        ],
        fulfilment: 'DELIVERY',
        ...HOME,
      });
      expect(res.statusCode).toBe(200);
    }

    const first = pharmacyDashboard.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard')).json(),
    );
    expect(first.shown).toBe(1);
    expect(first.missedDemand).toEqual([expect.objectContaining({ drugId: SECLO, times: 1 })]);

    // After 5 minutes, a fresh quote counts again
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 6 * MIN);
    await t.h.api(t.customer, 'POST', '/orders/quote', {
      items: ITEMS,
      fulfilment: 'DELIVERY',
      ...HOME,
    });
    const second = pharmacyDashboard.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard')).json(),
    );
    expect(second.shown).toBe(2);
    expect(second.missedDemand).toEqual([expect.objectContaining({ drugId: SECLO, times: 2 })]);

    await t.h.app.close();
  });

  it('does not lower acceptanceRate for an order the customer cancelled before the store answered', async () => {
    const t = await setup();
    const accepted = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${accepted.id}/respond`, {
      items: ITEMS.map((i) => ({ drugId: i.drugId, available: true })),
    });
    const cancelled = customerOrder.parse((await t.place()).json());
    await t.h.api(t.customer, 'POST', `/orders/${cancelled.id}/cancel`);
    const dash = pharmacyDashboard.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard')).json(),
    );
    expect(dash.received).toBe(2);
    expect(dash.acceptanceRate).toBe(100);
    await t.h.app.close();
  });

  it('does not penalize acceptanceRate for still-pending REQUESTED orders', async () => {
    const t = await setup();
    const a = customerOrder.parse((await t.place()).json());

    // Brand-new REQUESTED order only: acceptanceRate is null, not 0%.
    const before = pharmacyDashboard.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard')).json(),
    );
    expect(before.received).toBe(1);
    expect(before.waiting).toBe(1);
    expect(before.acceptanceRate).toBeNull();

    // Accept the first order -> 100%, then a second REQUESTED order arrives -> still 100%.
    await t.asStore(`POST /pharmacies/me/orders/${a.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: true },
      ],
    });
    await t.place();

    const after = pharmacyDashboard.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard')).json(),
    );
    expect(after.received).toBe(2);
    expect(after.waiting).toBe(1);
    expect(after.inProgress).toBe(1);
    expect(after.acceptanceRate).toBe(100);

    await t.h.app.close();
  });

  it('keeps older open orders visible on dashboard and order list even past 50 closed orders', async () => {
    const t = await setup();
    const older = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${older.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: true },
      ],
    });

    // Seed 52 newer DELIVERED orders directly in the store so the older ACCEPTED order is past limit=50.
    const baseTime = t.h.clock.now.getTime();
    for (let i = 1; i <= 52; i++) {
      const at = new Date(baseTime + i * 1000);
      const id = `ord_closed_${String(i).padStart(3, '0')}`;
      await t.store.orders.create(
        {
          id,
          code: `C${String(i).padStart(5, '0')}`,
          pharmacyId: t.pharmacyId,
          customerUserId: t.customer.id,
          prescriptionId: null,
          fulfilment: 'PICKUP',
          status: 'COLLECTED',
          itemsTotalPaisa: 1200,
          deliveryFeePaisa: 0,
          distanceKm: null,
          contactName: 'Rahim',
          contactPhoneEnc: null,
          address: null,
          lat: null,
          lng: null,
          note: null,
          handoverCode: '1234',
          codeAttempts: 0,
          codeLockedUntil: null,
          closeReason: null,
          createdAt: at,
          expiresAt: null,
          remindedAt: null,
          respondedAt: at,
          dispatchedAt: at,
          closedAt: at,
        },
        [],
      );
    }

    const dash = pharmacyDashboard.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/dashboard')).json(),
    );
    expect(dash.inProgress).toBe(1);
    expect(dash.waiting).toBe(0);

    const list = pharmacyOrdersResponse.parse(
      (await t.h.api(t.owner, 'GET', '/pharmacies/me/orders')).json(),
    );
    expect(list.orders.some((o) => o.id === older.id && o.status === 'ACCEPTED')).toBe(true);

    await t.h.app.close();
  });

  it('rejects respond and approve once expiresAt has passed even before the sweep runs', async () => {
    const t = await setup();

    // 1) REQUESTED order past 30 minutes: pharmacy cannot accept it even if sweep has not run.
    const a = customerOrder.parse((await t.place()).json());
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 31 * MIN);
    const lateRespond = await t.asStore(`POST /pharmacies/me/orders/${a.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: true },
      ],
    });
    expect(lateRespond.statusCode).toBe(409);
    expect(lateRespond.json().error.code).toBe('ORDER_STATE');
    expect(
      customerOrder.parse((await t.h.api(t.customer, 'GET', `/orders/${a.id}`)).json()).status,
    ).toBe('EXPIRED');

    // 2) AWAITING_CUSTOMER order past 2 hours: customer cannot approve it even if sweep has not run.
    const b = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${b.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: false },
      ],
    });
    t.h.clock.now = new Date(t.h.clock.now.getTime() + 121 * MIN);
    const lateApprove = await t.h.api(t.customer, 'POST', `/orders/${b.id}/approve`);
    expect(lateApprove.statusCode).toBe(409);
    expect(lateApprove.json().error.code).toBe('ORDER_STATE');
    expect(
      customerOrder.parse((await t.h.api(t.customer, 'GET', `/orders/${b.id}`)).json()).status,
    ).toBe('EXPIRED');

    await t.h.app.close();
  });

  it('enforces the 5-attempt handover code lockout atomically under concurrent wrong guesses', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: true },
      ],
    });
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/dispatch`);

    const wrong = o.handoverCode === '0000' ? '9999' : '0000';
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        t.asStore(`POST /pharmacies/me/orders/${o.id}/complete`, { code: wrong }),
      ),
    );
    const statuses = results.map((r) => r.statusCode).sort((a, b) => a - b);
    expect(statuses.filter((s) => s === 400)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(3);

    await t.h.app.close();
  });

  it('still returns 201 when push/SMS notification enqueue fails after the order commits', async () => {
    const t = await setup();
    vi.spyOn(t.h.queue, 'send').mockRejectedValue(new Error('queue temporarily down'));

    const res = await t.place();
    expect(res.statusCode).toBe(201);
    const created = customerOrder.parse(res.json());
    expect(created.status).toBe('REQUESTED');

    await t.h.app.close();
  });

  it('cancels open orders and clears store phone when a pharmacy owner erases their account', async () => {
    const t = await setup();
    const o = customerOrder.parse((await t.place()).json());
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/respond`, {
      items: [
        { drugId: NAPA, available: true },
        { drugId: SECLO, available: true },
      ],
    });
    await t.asStore(`POST /pharmacies/me/orders/${o.id}/dispatch`);

    await t.h.app.domain.eraseUser(t.owner.id);

    const view = customerOrder.parse((await t.h.api(t.customer, 'GET', `/orders/${o.id}`)).json());
    expect(view.status).toBe('CANCELLED');
    expect(view.closeReason).toBe('STORE_CLOSED');
    expect(view.pharmacy.phone).toBe('');

    await t.h.app.close();
  });
});
