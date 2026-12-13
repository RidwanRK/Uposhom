import type { MealTimes } from '@uposhom/shared';
import type { TFn } from '../i18n';
import { bucketOfHour, formatHHmmBn, toBn, type Bucket } from './bangla';
import { mealLabel } from './meal';
import { normalizePattern } from './patterns';

/** The server's defaults for a new profile, until the person's own meal times are known. */
const DEFAULT_MEALS: MealTimes = {
  morning: '08:00',
  noon: '13:30',
  evening: '18:00',
  night: '21:00',
};

const SLOTS: Record<number, (keyof MealTimes)[]> = {
  3: ['morning', 'noon', 'night'],
  4: ['morning', 'noon', 'evening', 'night'],
};

/** The amounts of a pattern that are actually taken: '1+0+½' gives ['1', '½']. */
const amounts = (pattern: string) => {
  const p = normalizePattern(pattern);
  return p.slots === 0 ? [] : p.canonical.split('+').filter((q) => q !== '0');
};

/** How many clock times a pattern needs: one per dose of the day. None for SOS or a bad pattern. */
export const dosesPerDay = (pattern: string): number => amounts(pattern).length;

/**
 * The time of each dose of the day for a medicine not related to food: those the person picked, or
 * the meal times the schedule engine would use when they have picked none (or not one per dose).
 */
export function doseTimes(
  pattern: string,
  picked: string[] | undefined,
  meals: MealTimes = DEFAULT_MEALS,
): string[] {
  const count = dosesPerDay(pattern);
  if (picked && picked.length === count) return picked;
  const p = normalizePattern(pattern);
  const slots = SLOTS[p.slots] ?? [];
  return p.canonical.split('+').flatMap((q, i) => (q !== '0' && slots[i] ? [meals[slots[i]]] : []));
}

/** The hours offered for each part of the day, in the order they come. */
export const HOURS: Record<Bucket, number[]> = {
  morning: [4, 5, 6, 7, 8, 9, 10, 11],
  noon: [12, 13, 14, 15],
  evening: [16, 17, 18, 19],
  night: [20, 21, 22, 23, 0, 1, 2, 3],
};

export const bucketOfClock = (hhmm: string): Bucket => bucketOfHour(Number(hhmm.slice(0, 2)));

/**
 * When a confirmed medicine is taken, as words: the picked clock times ('1 × 8:30 AM'), or the
 * pattern with its food or sleep timing.
 */
export function takenWhen(
  t: TFn,
  m: { pattern: string; mealRelation: string; asNeeded: boolean; times?: string[] },
): string {
  if (m.asNeeded) return t('rx.asNeeded');
  if (m.times?.length) {
    const each = amounts(m.pattern);
    return m.times.map((c, i) => `${toBn(each[i] ?? '1')} × ${formatHHmmBn(c)}`).join(', ');
  }
  return [toBn(m.pattern), mealLabel(t, m.mealRelation)].filter(Boolean).join(' · ');
}
