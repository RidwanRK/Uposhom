import { beforeEach, describe, expect, it } from 'vitest';
import { setCurrentLang } from '../i18n/lang';
import {
  canStartOrderFromStore,
  EXPLORE_RADIUS_KM,
  formatTabBadge,
  localBdMobile,
  minutesLeft,
  orderLinesEqual,
  orderStoresForCheckout,
  pharmacyOrderTotals,
  pickDefaultStore,
  segmentOf,
  shouldShowHandoverCode,
  statusTone,
  taka,
  validateCheckoutForm,
} from './orders';

describe('order helpers', () => {
  beforeEach(() => setCurrentLang('bn'));

  it('puts each status in the right list', () => {
    expect(segmentOf('REQUESTED')).toBe('NEW');
    expect(segmentOf('AWAITING_CUSTOMER')).toBe('ACTIVE');
    expect(segmentOf('ACCEPTED')).toBe('ACTIVE');
    expect(segmentOf('OUT_FOR_DELIVERY')).toBe('ACTIVE');
    expect(segmentOf('READY_FOR_PICKUP')).toBe('ACTIVE');
    for (const s of [
      'DELIVERED',
      'COLLECTED',
      'DECLINED',
      'EXPIRED',
      'CANCELLED',
      'FAILED',
    ] as const)
      expect(segmentOf(s)).toBe('DONE');
  });

  it('colours a finished order by how it ended', () => {
    expect(statusTone('DELIVERED')).toBe('green');
    expect(statusTone('FAILED')).toBe('red');
    expect(statusTone('EXPIRED')).toBe('gray');
    expect(statusTone('REQUESTED')).toBe('amber');
  });

  it('shows whole taka without decimals, in the app language', () => {
    expect(taka(212)).toBe('৳২১২');
    expect(taka(62.5)).toBe('৳৬২.৫০');
    setCurrentLang('en');
    expect(taka(62.5)).toBe('৳62.50');
  });

  it('counts the minutes left, never below zero', () => {
    const now = Date.parse('2026-12-06T10:00:00Z');
    expect(minutesLeft('2026-12-06T10:12:30Z', now)).toBe(13);
    expect(minutesLeft('2026-12-06T09:50:00Z', now)).toBe(0);
    expect(minutesLeft(null, now)).toBeNull();
  });

  it('drops deliveryFee and total to 0 when all medicines are marked unavailable on a REQUESTED order', () => {
    const order = {
      status: 'REQUESTED' as const,
      items: [
        { drugId: 'a', lineTotal: 12 },
        { drugId: 'b', lineTotal: 180 },
      ],
      itemsTotal: 192,
      deliveryFee: 50,
    };
    expect(pharmacyOrderTotals(order, { a: true, b: true })).toEqual({
      haveCount: 2,
      itemsTotal: 192,
      deliveryFee: 50,
      total: 242,
    });
    expect(pharmacyOrderTotals(order, { a: true, b: false })).toEqual({
      haveCount: 1,
      itemsTotal: 12,
      deliveryFee: 50,
      total: 62,
    });
    expect(pharmacyOrderTotals(order, { a: false, b: false })).toEqual({
      haveCount: 0,
      itemsTotal: 0,
      deliveryFee: 0,
      total: 0,
    });
  });

  it('guards ordering from a store card when cart is empty and no priced medicine is selected', () => {
    expect(EXPLORE_RADIUS_KM).toBe(5);
    expect(canStartOrderFromStore(null, 0)).toBe(false);
    expect(canStartOrderFromStore({ indicativePrice: 0 }, 0)).toBe(false);
    expect(canStartOrderFromStore({ indicativePrice: 12 }, 0)).toBe(true);
    expect(canStartOrderFromStore(null, 1)).toBe(true);
  });

  it('validates checkout contact and delivery fields including Bangla mobile digits', () => {
    expect(
      validateCheckoutForm({
        name: 'Rahim',
        phone: '০১৭১২৩৪৫৬৭৮',
        address: 'Road 7, Mirpur 11',
        delivery: true,
      }),
    ).toEqual({
      nameMissing: false,
      phoneInvalid: false,
      addressMissing: false,
      isValid: true,
    });

    expect(
      validateCheckoutForm({ name: ' ', phone: '01234', address: '', delivery: true }),
    ).toEqual({
      nameMissing: true,
      phoneInvalid: true,
      addressMissing: true,
      isValid: false,
    });

    // Pickup does not require a delivery address
    expect(
      validateCheckoutForm({ name: 'Rahim', phone: '+8801712345678', address: '', delivery: false }),
    ).toEqual({
      nameMissing: false,
      phoneInvalid: false,
      addressMissing: false,
      isValid: true,
    });
  });

  it('detects when checkout lines differ from debounced quoteLines', () => {
    expect(orderLinesEqual([{ drugId: 'a', qty: 10 }], [{ drugId: 'a', qty: 10 }])).toBe(true);
    expect(orderLinesEqual([{ drugId: 'a', qty: 11 }], [{ drugId: 'a', qty: 10 }])).toBe(false);
    expect(
      orderLinesEqual(
        [{ drugId: 'a', qty: 10 }],
        [
          { drugId: 'a', qty: 10 },
          { drugId: 'b', qty: 5 },
        ],
      ),
    ).toBe(false);
  });

  it('formats tab badge counts in the app language and caps at 9+', () => {
    expect(formatTabBadge(0)).toBeNull();
    expect(formatTabBadge(undefined)).toBeNull();
    expect(formatTabBadge(3)).toBe('৩');
    expect(formatTabBadge(12)).toBe('৯+');
    setCurrentLang('en');
    expect(formatTabBadge(3)).toBe('3');
    expect(formatTabBadge(12)).toBe('9+');
  });

  it('deprioritizes an excluded store and picks another store by default', () => {
    const stores = [{ pharmacyId: 'declined_1' }, { pharmacyId: 'other_2' }, { pharmacyId: 'other_3' }];
    expect(orderStoresForCheckout(stores, 'declined_1').map((s) => s.pharmacyId)).toEqual([
      'other_2',
      'other_3',
      'declined_1',
    ]);
    expect(pickDefaultStore(stores, null, 'declined_1')?.pharmacyId).toBe('other_2');
    // Falls back to the excluded store only if no other store is available
    expect(pickDefaultStore([{ pharmacyId: 'declined_1' }], null, 'declined_1')?.pharmacyId).toBe(
      'declined_1',
    );
  });

  it('shows the handover code only after the pharmacy has accepted', () => {
    expect(shouldShowHandoverCode('REQUESTED')).toBe(false);
    expect(shouldShowHandoverCode('AWAITING_CUSTOMER')).toBe(false);
    expect(shouldShowHandoverCode('ACCEPTED')).toBe(true);
    expect(shouldShowHandoverCode('OUT_FOR_DELIVERY')).toBe(true);
    expect(shouldShowHandoverCode('READY_FOR_PICKUP')).toBe(true);
    expect(shouldShowHandoverCode('DELIVERED')).toBe(false);
    expect(shouldShowHandoverCode('CANCELLED')).toBe(false);
  });

  it('normalizes stored msisdn formats to local 01XXXXXXXXX without corrupting prefixes', () => {
    expect(localBdMobile('8801712345678')).toBe('01712345678');
    expect(localBdMobile('+8801712345678')).toBe('01712345678');
    expect(localBdMobile('01712345678')).toBe('01712345678');
    expect(localBdMobile('৮৮০১৭১২৩৪৫৬৭৮')).toBe('01712345678');
    expect(localBdMobile(null)).toBe('');
  });
});
