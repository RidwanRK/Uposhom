import type { MealRelation } from '@uposhom/shared';
import type { TFn } from '../i18n';

/** Every choice on the confirm card, in the order shown: food first, then sleep, then neither. */
export const MEAL_CHOICES: readonly MealRelation[] = [
  'AC',
  'PC',
  'WITH_MEAL',
  'BEFORE_SLEEP',
  'AFTER_WAKING',
  'NONE',
];

/** Before sleep and after waking are once a day (the schedule engine says TIMING_ONCE_A_DAY otherwise). */
export const isSleepTiming = (m: string | undefined) =>
  m === 'BEFORE_SLEEP' || m === 'AFTER_WAKING';

/**
 * How a dose's food or sleep timing reads on a card, or null when it has none (NONE or unknown).
 * One place, so the dose card, the day arc and the home hero always say the same thing.
 */
export function mealLabel(t: TFn, relation: string | undefined): string | null {
  switch (relation) {
    case 'AC':
      return t('dose.mealAC');
    case 'PC':
      return t('dose.mealPC');
    case 'WITH_MEAL':
      return t('dose.mealWith');
    case 'BEFORE_SLEEP':
      return t('dose.mealSleep');
    case 'AFTER_WAKING':
      return t('dose.mealWaking');
    default:
      return null;
  }
}

/** The option's label on the confirm card, where NONE needs words of its own. */
export function mealChoiceLabel(t: TFn, relation: MealRelation): string {
  return mealLabel(t, relation) ?? t('dose.mealNoFood');
}
