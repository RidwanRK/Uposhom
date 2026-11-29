import { afterEach, describe, expect, it } from 'vitest';
import { bn } from '../i18n/bn';
import { en } from '../i18n/en';
import { setCurrentLang } from '../i18n/lang';
import { formatClockBn, formatMoneyBn, toBn } from './bangla';
import { durationBn, formatDateBn, relativeAgoBn } from './dates';
import { formAndStrengthBn, medicineNames } from './drug';
import { displayPattern, durationLabelBn } from './patterns';
import { answerScheduleQuestion } from './scheduleAnswer';

afterEach(() => setCurrentLang('bn'));

/** Every leaf path, with arrays reduced to their length. */
function shape(o: unknown, prefix = ''): string[] {
  if (Array.isArray(o)) return [`${prefix}[${o.length}]`];
  if (o && typeof o === 'object') {
    return Object.entries(o).flatMap(([k, v]) => shape(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}

describe('dictionaries', () => {
  it('English has exactly the Bangla keys, lists of the same length, and no empty strings', () => {
    expect(shape(en).sort()).toEqual(shape(bn).sort());
    const empty = shape(en).filter((p) => {
      const v = p
        .replace(/\[\d+\]$/, '')
        .split('.')
        .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en);
      return typeof v === 'string' && v.trim() === '';
    });
    expect(empty).toEqual([]);
  });

  it('keeps the same {{placeholders}} in both languages', () => {
    const vars = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');
    const leaf = (d: unknown, path: string) =>
      path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], d);
    for (const p of shape(bn).filter((x) => !x.endsWith(']'))) {
      expect(vars(leaf(en, p) as string), p).toBe(vars(leaf(bn, p) as string));
    }
  });
});

describe('formatting follows the app language', () => {
  it('Bangla by default', () => {
    expect(toBn('08:30')).toBe('০৮:৩০');
    expect(formatClockBn(20, 30)).toBe('রাত ০৮:৩০');
    expect(durationLabelBn(30)).toBe('১ মাস');
  });

  it('English: Latin digits, AM/PM, English words', () => {
    setCurrentLang('en');
    expect(toBn('08:30')).toBe('08:30');
    expect(formatClockBn(8, 30)).toBe('8:30 AM');
    expect(formatClockBn(20, 5)).toBe('8:05 PM');
    expect(formatClockBn(0, 0)).toBe('12:00 AM');
    expect(formatMoneyBn(5)).toBe('৳5.00');
    expect(formatDateBn('2026-11-21T10:00:00+06:00')).toBe('Saturday, 21 November 2026');
    expect(durationBn(130)).toBe('2 h 10 min');
    expect(durationLabelBn(7)).toBe('7 days');
    expect(durationLabelBn(1)).toBe('1 day');
    expect(durationLabelBn(60)).toBe('2 months');
    expect(displayPattern('1+0+1')).toBe('1+0+1');
    expect(displayPattern('SOS')).toBe('As needed (SOS)');
    const now = Date.parse('2026-11-21T12:00:00+06:00');
    expect(relativeAgoBn(now - 3 * 3600_000, now)).toBe('3 hours ago');
    expect(relativeAgoBn(now - 24 * 3600_000, now)).toBe('1 day ago');
  });

  it('formats form and strength per language', () => {
    expect(formAndStrengthBn('Tablet', '500mg')).toBe('ট্যাবলেট • ৫০০ মি.গ্রা.');
    setCurrentLang('en');
    expect(formAndStrengthBn('Tablet', '500mg')).toBe('Tablet • 500mg');
  });
});

describe('medicine names', () => {
  it('Bangla shows the Bangla name with the English name underneath', () => {
    expect(medicineNames('Napa', 'নাপা')).toEqual({ primary: 'নাপা', secondary: 'Napa' });
    expect(medicineNames('Napa', undefined)).toEqual({ primary: 'Napa' });
  });

  it('English shows only the English name', () => {
    setCurrentLang('en');
    expect(medicineNames('Napa', 'নাপা')).toEqual({ primary: 'Napa' });
  });
});

describe('offline schedule answers in English', () => {
  const doses = [
    {
      dueAt: '2026-11-21T20:00:00+06:00',
      medicine: 'Napa Extra',
      medicineBn: 'নাপা এক্সট্রা',
      instructions: 'রাত, খাবার পর',
      status: 'SCHEDULED',
    },
  ];
  const now = Date.parse('2026-11-21T12:00:00+06:00');

  it('answers "next" and "left" with English names and times', () => {
    setCurrentLang('en');
    expect(answerScheduleQuestion(doses, 'When is my next medicine?', now)).toBe(
      'Next medicine at 8:00 PM: Napa Extra.',
    );
    expect(answerScheduleQuestion(doses, 'Which medicines are left today?', now)).toBe(
      '1 more medicine left today: 8:00 PM Napa Extra.',
    );
    expect(answerScheduleQuestion([], 'next?', now)).toBe('No more medicines left today.');
  });
});
