import { afterEach, describe, expect, it } from 'vitest';
import { tr } from '../i18n';
import { setCurrentLang } from '../i18n/lang';
import { HOURS, bucketOfClock, doseTimes, dosesPerDay, takenWhen } from './doseTimes';

describe('dose times', () => {
  afterEach(() => setCurrentLang('bn'));

  it('asks for one time per dose of the day', () => {
    expect(dosesPerDay('1+0+1')).toBe(2);
    expect(dosesPerDay('1+1+1+1')).toBe(4);
    expect(dosesPerDay('SOS')).toBe(0);
    expect(dosesPerDay('sometimes')).toBe(0);
  });

  it('starts at the meal times and keeps picked times only while they fit the pattern', () => {
    const meals = { morning: '07:00', noon: '13:00', evening: '17:00', night: '22:00' };
    expect(doseTimes('1+0+1', undefined, meals)).toEqual(['07:00', '22:00']);
    expect(doseTimes('0+0+1+0', undefined, meals)).toEqual(['17:00']);
    expect(doseTimes('1+0+1', ['10:00', '16:30'], meals)).toEqual(['10:00', '16:30']);
    expect(doseTimes('1+1+1', ['10:00', '16:30'], meals)).toEqual(['07:00', '13:00', '22:00']);
    expect(doseTimes('SOS', undefined, meals)).toEqual([]);
  });

  it('offers every hour once, under its own part of the day', () => {
    const all = Object.values(HOURS).flat();
    expect(new Set(all).size).toBe(24);
    for (const [bucket, hours] of Object.entries(HOURS)) {
      for (const h of hours) expect(bucketOfClock(`${String(h).padStart(2, '0')}:00`)).toBe(bucket);
    }
  });

  it('says the picked times instead of the pattern', () => {
    setCurrentLang('en');
    const m = { pattern: '1+0+½', mealRelation: 'NONE', asNeeded: false };
    expect(takenWhen(tr, { ...m, times: ['08:30', '16:00'] })).toBe('1 × 8:30 AM, ½ × 4:00 PM');
    expect(takenWhen(tr, m)).toBe('1+0+½');
    expect(takenWhen(tr, { ...m, asNeeded: true, times: ['08:30'] })).toBe(tr('rx.asNeeded'));
  });
});
