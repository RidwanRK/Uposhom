import type { OrderStatus } from '@uposhom/shared';
import { toBn } from './bangla';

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

/** Default nearby-pharmacy discovery radius in Explore, aligned with DELIVERY_MAX_KM (5 km). */
export const EXPLORE_RADIUS_KM = 5;

/** True when tapping "Order online from this store" will have at least one orderable medicine. */
export function canStartOrderFromStore(
  selectedDrug: { indicativePrice: number } | null,
  cartCount: number,
): boolean {
  return cartCount > 0 || (selectedDrug !== null && selectedDrug.indicativePrice > 0);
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
        order.items
          .filter((i) => have[i.drugId] ?? true)
          .reduce((s, i) => s + i.lineTotal, 0) * 100,
      ) / 100
    : order.itemsTotal;
  const deliveryFee = requested && haveCount === 0 ? 0 : order.deliveryFee;
  const total = Math.round((itemsTotal + deliveryFee) * 100) / 100;
  return { haveCount, itemsTotal, deliveryFee, total };
}
