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
