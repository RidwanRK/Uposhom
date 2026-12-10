import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

import { MAX_ITEMS, useCart } from './cart';

const makeItem = (i: number) => ({
  drugId: `drug_${i}`,
  nameEn: `Drug ${i}`,
  nameBn: `ওষুধ ${i}`,
  strength: '500mg',
  form: 'Tablet',
  indicativePrice: 5,
});

describe('useCart', () => {
  beforeEach(() => useCart.getState().reset());

  it('returns false when adding a 21st distinct medicine, while still allowing existing items to increment', () => {
    for (let i = 0; i < MAX_ITEMS; i++) {
      expect(useCart.getState().add(makeItem(i), 10)).toBe(true);
    }
    expect(useCart.getState().items).toHaveLength(MAX_ITEMS);

    // 21st distinct medicine is rejected with false
    expect(useCart.getState().add(makeItem(99), 10)).toBe(false);
    expect(useCart.getState().items).toHaveLength(MAX_ITEMS);

    // Incrementing an already-present medicine still succeeds
    expect(useCart.getState().add(makeItem(0), 5)).toBe(true);
    expect(useCart.getState().items.find((x) => x.drugId === 'drug_0')?.qty).toBe(15);
  });
});
