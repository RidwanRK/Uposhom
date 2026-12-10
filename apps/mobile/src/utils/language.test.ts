import { afterEach, describe, expect, it } from 'vitest';
import { bn } from '../i18n/bn';
import { en } from '../i18n/en';
import { changeLanguage, tCount, tr, trList } from '../i18n';
import { setCurrentLang } from '../i18n/lang';
import { bilingualLabel, formatClockBn, formatMoneyBn, toBn } from './bangla';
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

describe('counts and filled-in lists', () => {
  afterEach(() => changeLanguage('bn'));

  it('every count …One key ({{n}} in it) has its plural twin', () => {
    const leaf = (path: string) =>
      path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en);
    const keys = new Set(shape(bn));
    // Only counts: a key such as doctorSummary.scopeOne ("This entry") just ends in "One".
    const orphans = [...keys].filter(
      (k) => k.endsWith('One') && String(leaf(k)).includes('{{n}}') && !keys.has(k.slice(0, -3)),
    );
    expect(orphans).toEqual([]);
  });

  it('English says "1 medicine" but "2 medicines"; Bangla keeps its own digits', async () => {
    await changeLanguage('en');
    expect(tCount(tr, 'schedule.medicines', 1)).toBe('1 medicine');
    expect(tCount(tr, 'schedule.medicines', 2)).toBe('2 medicines');
    expect(tCount(tr, 'orders.attemptsLeft', 1)).toBe('That code is not right. 1 try left.');
    expect(tCount(tr, 'schedule.dayA11y', 1, { date: 'Mon 8 Dec' })).toBe('Mon 8 Dec, 1 medicine');
    await changeLanguage('bn');
    expect(tCount(tr, 'schedule.medicines', 1)).toBe('১টি ওষুধ');
  });

  it('the Premium perks have every number filled in, in both languages', async () => {
    const vars = { members: 7, freeMembers: 2, scans: 100, freeScans: 5, sms: 500, freeSms: 30 };
    for (const lang of ['bn', 'en'] as const) {
      await changeLanguage(lang);
      expect(trList('premium.perks', vars).filter((p) => p.includes('{{'))).toEqual([]);
    }
  });

  it('pharmacy.pinDone prompts the owner to save in both languages', async () => {
    await changeLanguage('en');
    expect(tr('pharmacy.pinDone').toLowerCase()).toContain('save');
    await changeLanguage('bn');
    expect(tr('pharmacy.pinDone')).toContain('সংরক্ষণ');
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

  it('bilingualLabel appends English hint only in Bangla mode', () => {
    setCurrentLang('bn');
    expect(bilingualLabel('পার্টনার', 'Partner')).toBe('পার্টনার (Partner)');
    expect(bilingualLabel('স্টকে আছে', 'In Stock')).toBe('স্টকে আছে (In Stock)');
    setCurrentLang('en');
    expect(bilingualLabel('Partner', 'Partner')).toBe('Partner');
    expect(bilingualLabel('In stock', 'In Stock')).toBe('In stock');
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
