import { describe, expect, it } from 'vitest';
import { maskEmail, normalizeEmail } from './email';

describe('email', () => {
  it('trims and lower-cases, as the server stores it', () => {
    expect(normalizeEmail('  Rahima@Gmail.COM ')).toBe('rahima@gmail.com');
    expect(normalizeEmail('rahim.uddin+uposhom@example.com.bd')).toBe(
      'rahim.uddin+uposhom@example.com.bd',
    );
  });

  it('refuses what is clearly not an address', () => {
    for (const bad of ['', 'rahima', 'rahima@', '@gmail.com', 'ra him@gmail.com', '01973579363']) {
      expect(normalizeEmail(bad), bad).toBeNull();
    }
    expect(normalizeEmail(`${'a'.repeat(250)}@x.com`)).toBeNull();
  });

  it('masks for display', () => {
    expect(maskEmail('rahim.uddin@gmail.com')).toBe('ra***@gmail.com');
    expect(maskEmail('r@x.com')).toBe('r***@x.com');
  });
});
