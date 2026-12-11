import { afterEach, describe, expect, it } from 'vitest';
import { setCurrentLang } from '../i18n/lang';
import { formStrengthFormBn, strengthBn } from './drug';
import { isStorePhone, shouldCollectCash, statusLabelKey } from './orders';

afterEach(() => setCurrentLang('bn'));

describe('store phone', () => {
  it('takes Bangladeshi mobiles and landlines, typed any common way', () => {
    for (const ok of [
      '01744444444',
      '+880 1744-444444',
      '০১৭৪৪৪৪৪৪৪৪',
      '02-9876543',
      '02-55012345',
      '',
    ])
      expect(isStorePhone(ok)).toBe(true);
  });
  it('refuses numbers nobody can call', () => {
    for (const bad of ['12', '017-1234', 'abc', '1744444444', '017444444444444'])
      expect(isStorePhone(bad)).toBe(false);
  });
});

describe('order labels', () => {
  it('names an order that was sent out and never completed', () => {
    expect(statusLabelKey({ status: 'EXPIRED', closeReason: 'NOT_COMPLETED' })).toBe(
      'NOT_COMPLETED',
    );
    expect(statusLabelKey({ status: 'EXPIRED', closeReason: 'NO_RESPONSE' })).toBe('EXPIRED');
    expect(statusLabelKey({ status: 'DELIVERED', closeReason: null })).toBe('DELIVERED');
  });
  it('asks to collect cash only once the order is going ahead', () => {
    expect(shouldCollectCash('AWAITING_CUSTOMER', 1)).toBe(false);
    expect(shouldCollectCash('ACCEPTED', 1)).toBe(true);
    expect(shouldCollectCash('READY_FOR_PICKUP', 2)).toBe(true);
    expect(shouldCollectCash('REQUESTED', 0)).toBe(false);
    expect(shouldCollectCash('DELIVERED', 2)).toBe(false);
  });
});

describe('medicine labels in Bangla', () => {
  it('keeps each unit next to its own number when units differ', () => {
    expect(strengthBn('120mg/5ml')).toBe('১২০ মি.গ্রা./৫ মি.লি.');
    expect(strengthBn('500mg+65mg')).toBe('৫০০+৬৫ মি.গ্রা.');
    expect(strengthBn('500mg')).toBe('৫০০ মি.গ্রা.');
  });
  it('translates catalogue forms word by word, and leaves unknown ones as printed', () => {
    expect(formStrengthFormBn('Tablet (Extended Release)')).toBe('ট্যাবলেট (এক্সটেন্ডেড রিলিজ)');
    expect(formStrengthFormBn('Oral Suspension')).toBe('মুখে খাওয়ার সাসপেনশন');
    expect(formStrengthFormBn('Powder for Suspension')).toBe('সাসপেনশন বানানোর পাউডার');
    expect(formStrengthFormBn('IM/IV Injection')).toBe('IM/IV ইনজেকশন');
    expect(formStrengthFormBn('Medicated Bar')).toBe('Medicated Bar');
  });
  it('stays as printed in English', () => {
    setCurrentLang('en');
    expect(strengthBn('120mg/5ml')).toBe('120mg/5ml');
    expect(formStrengthFormBn('Tablet (Extended Release)')).toBe('Tablet (Extended Release)');
  });
});
