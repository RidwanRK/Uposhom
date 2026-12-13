import { describe, expect, it } from 'vitest';
import { addressLine } from './address';

describe('addressLine', () => {
  it('uses the whole address without the country or a plus code', () => {
    expect(
      addressLine({ formattedAddress: 'QCW9+4X, House 12, Road 5, Dhaka 1209, Bangladesh' }),
    ).toBe('House 12, Road 5, Dhaka 1209');
  });

  it('falls back to the parts, once each', () => {
    expect(
      addressLine({ name: 'Road 5', street: 'Road 5', district: 'Dhanmondi', city: 'Dhaka' }),
    ).toBe('Road 5, Dhanmondi, Dhaka');
  });

  it('is empty when the phone knows nothing', () => {
    expect(addressLine(undefined)).toBe('');
    expect(addressLine({ name: null, formattedAddress: 'Bangladesh' })).toBe('');
  });
});
