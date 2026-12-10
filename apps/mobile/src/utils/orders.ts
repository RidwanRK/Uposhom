import type { OrderStatus } from '@uposhom/shared';
import { toBn, toLatinDigits } from './bangla';

/** The pharmacy's three lists. */
export type OrderSegment = 'NEW' | 'ACTIVE' | 'DONE';

export function segmentOf(status: OrderStatus): OrderSegment {
  if (status === 'REQUESTED') return 'NEW';
  if (
    status === 'AWAITING_CUSTOMER' ||
    status === 'ACCEPTED' ||
    status === 'OUT_FOR_DELIVERY' ||
    status === 'READY_FOR_PICKUP'
  ) {
    return 'ACTIVE';
  }
  return 'DONE';
}

export type StatusTone = 'primary' | 'amber' | 'green' | 'gray' | 'red';

export function statusTone(status: OrderStatus): StatusTone {
  switch (status) {
    case 'REQUESTED':
    case 'AWAITING_CUSTOMER':
      return 'amber';
    case 'ACCEPTED':
    case 'OUT_FOR_DELIVERY':
    case 'READY_FOR_PICKUP':
      return 'primary';
    case 'DELIVERED':
    case 'COLLECTED':
      return 'green';
    case 'DECLINED':
    case 'FAILED':
      return 'red';
    default:
      return 'gray';
  }
}

/**
 * The status to show. An order the store sent out but never completed is EXPIRED with
 * closeReason NOT_COMPLETED: it gets its own label, not "no reply".
 */
export function statusLabelKey(order: {
  status: OrderStatus;
  closeReason: string | null;
}): OrderStatus | 'NOT_COMPLETED' {
  return order.status === 'EXPIRED' && order.closeReason === 'NOT_COMPLETED'
    ? 'NOT_COMPLETED'
    : order.status;
}

/** "Collect ৳X cash" is shown only once the order is going ahead (not while the customer decides). */
export function shouldCollectCash(status: OrderStatus, haveCount: number): boolean {
  return (
    haveCount > 0 &&
    (status === 'REQUESTED' ||
      status === 'ACCEPTED' ||
      status === 'OUT_FOR_DELIVERY' ||
      status === 'READY_FOR_PICKUP')
  );
}

/**
 * A store number customers can call: a Bangladeshi mobile (01XXXXXXXXX) or landline (0 and 8–10
 * digits, e.g. 02-9876543), with or without +88, spaces or dashes. Empty is allowed (not filled in).
 */
export function isStorePhone(phone: string): boolean {
  const s = toLatinDigits(phone).replace(/[\s-]/g, '');
  return s === '' || /^(\+?88)?0\d{8,10}$/.test(s);
}

/** ৳২১২ or ৳৬২.৫০: whole taka without decimals, in the app language's digits. */
export function taka(amount: number): string {
  const s = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return `৳${toBn(s)}`;
}

/** Whole minutes left until `iso`, never below zero. */
export function minutesLeft(iso: string | null, now: number = Date.now()): number | null {
  if (!iso) return null;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60_000));
}

/** Normalizes a stored Bangladeshi number ('8801...', '+8801...', or '01...') to '01XXXXXXXXX'. */
export function localBdMobile(msisdn: string | null | undefined): string {
  if (!msisdn) return '';
  return toLatinDigits(msisdn)
    .trim()
    .replace(/^\+?88/, '');
}

/** True when the customer should see the 4-digit handover code (only once the pharmacy accepted). */
export function shouldShowHandoverCode(status: OrderStatus): boolean {
  return status === 'ACCEPTED' || status === 'OUT_FOR_DELIVERY' || status === 'READY_FOR_PICKUP';
}

/** Compact localized badge text for a tab icon (e.g. '৩' or '৯+'), or null when zero. */
export function formatTabBadge(count: number | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > 9 ? `${toBn(9)}+` : toBn(count);
}

/** Default nearby-pharmacy discovery radius in Explore, aligned with DELIVERY_MAX_KM (5 km). */
export const EXPLORE_RADIUS_KM = 5;

/** True when tapping "Order online from this store" will have at least one orderable medicine. */
export function canStartOrderFromStore(
  selectedDrug: { indicativePrice: number } | null,
  cartCount: number,
): boolean {
  return cartCount > 0 || (selectedDrug !== null && selectedDrug.indicativePrice > 0);
}

const BD_MOBILE = /^(\+?88)?01[3-9]\d{8}$/;

export interface CheckoutValidation {
  nameMissing: boolean;
  phoneInvalid: boolean;
  addressMissing: boolean;
  isValid: boolean;
}

/** Moves a previously declined/unanswered store to the bottom of Checkout's store list. */
export function orderStoresForCheckout<T extends { pharmacyId: string }>(
  stores: readonly T[],
  excludeId: string | null,
): T[] {
  if (!excludeId) return [...stores];
  return [
    ...stores.filter((s) => s.pharmacyId !== excludeId),
    ...stores.filter((s) => s.pharmacyId === excludeId),
  ];
}

/** Picks the explicitly selected store, or the first non-excluded store (falling back to the first). */
export function pickDefaultStore<T extends { pharmacyId: string }>(
  stores: readonly T[],
  selectedId: string | null,
  excludeId: string | null,
): T | undefined {
  if (selectedId) {
    const exact = stores.find((s) => s.pharmacyId === selectedId);
    if (exact) return exact;
  }
  if (excludeId) {
    const other = stores.find((s) => s.pharmacyId !== excludeId);
    if (other) return other;
  }
  return stores[0];
}

/** True when two checkout item lists have identical drugIds and quantities in order. */
export function orderLinesEqual(
  a: ReadonlyArray<{ drugId: string; qty: number }>,
  b: ReadonlyArray<{ drugId: string; qty: number }>,
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]?.drugId !== b[i]?.drugId || a[i]?.qty !== b[i]?.qty) return false;
  }
  return true;
}

/** Validates customer contact & delivery fields on Checkout so inline errors can be shown. */
export function validateCheckoutForm(input: {
  name: string;
  phone: string;
  address: string;
  delivery: boolean;
}): CheckoutValidation {
  const nameMissing = input.name.trim().length === 0;
  const phoneInvalid = !BD_MOBILE.test(toLatinDigits(input.phone).replace(/[\s-]/g, ''));
  const addressMissing = input.delivery && input.address.trim().length === 0;
  return {
    nameMissing,
    phoneInvalid,
    addressMissing,
    isValid: !nameMissing && !phoneInvalid && !addressMissing,
  };
}

/**
 * Totals shown on the pharmacy order detail screen. While the store is marking availability on a
 * REQUESTED order, totals follow the toggles; if 0 medicines are available, delivery fee & total
 * drop to 0 so the store never sees a misleading delivery-fee-only total.
 */
export function pharmacyOrderTotals(
  order: {
    status: OrderStatus;
    items: Array<{ drugId: string; lineTotal: number }>;
    itemsTotal: number;
    deliveryFee: number;
  },
  have: Record<string, boolean>,
): { haveCount: number; itemsTotal: number; deliveryFee: number; total: number } {
  const requested = order.status === 'REQUESTED';
  const haveCount = order.items.filter((i) => have[i.drugId] ?? true).length;
  const itemsTotal = requested
    ? Math.round(
        order.items.filter((i) => have[i.drugId] ?? true).reduce((s, i) => s + i.lineTotal, 0) *
          100,
      ) / 100
    : order.itemsTotal;
  const deliveryFee = requested && haveCount === 0 ? 0 : order.deliveryFee;
  const total = Math.round((itemsTotal + deliveryFee) * 100) / 100;
  return { haveCount, itemsTotal, deliveryFee, total };
}
