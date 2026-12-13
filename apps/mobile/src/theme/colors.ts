import { colorTokens } from './colorTokens';

export const colors = {
  ...colorTokens,
  status: {
    taken: colorTokens.taken,
    snooze: colorTokens.snooze,
    skip: colorTokens.skip,
  },
} as const;

export type ColorName = keyof typeof colorTokens;

/**
 * The six pastel tint pairs of design.md (tint-* / on-tint-*): meal-time buckets, quick actions,
 * icon wells and family member cards. Each `fg` carries an icon or a short label on its `bg`.
 */
export const tints = {
  sun: { bg: colorTokens.tintSun, fg: colorTokens.onTintSun },
  peach: { bg: colorTokens.tintPeach, fg: colorTokens.onTintPeach },
  sky: { bg: colorTokens.tintSky, fg: colorTokens.onTintSky },
  lilac: { bg: colorTokens.tintLilac, fg: colorTokens.onTintLilac },
  mint: { bg: colorTokens.tintMint, fg: colorTokens.onTintMint },
  rose: { bg: colorTokens.tintRose, fg: colorTokens.onTintRose },
} as const;

export type TintName = keyof typeof tints;

/** Rotating tints for lists of people or items, so neighbouring cards are easy to tell apart. */
export const TINT_CYCLE: TintName[] = ['sky', 'peach', 'mint', 'lilac', 'sun', 'rose'];

/**
 * The "Today's tip" card: a soft two-colour gradient (from, to) with a deep colour of the same family
 * for its icon, title and dots. Each tip takes the next one. `ink` is at least 4.5:1 on both ends.
 */
export const TIP_PALETTES = [
  { from: '#FFE38F', to: '#FFBE98', ink: '#6E3500' },
  { from: '#AEE3FF', to: '#C3CBFF', ink: '#143A7B' },
  { from: '#A6F0D2', to: '#B5E6FF', ink: '#00493A' },
  { from: '#FFC4D6', to: '#FFD6A8', ink: '#861237' },
  { from: '#D6C4FF', to: '#FFC8E4', ink: '#47269B' },
] as const;

/** Part-of-day buckets (design.md: morning, noon, evening, night) each own one tint. */
export const MEAL_TINT = {
  morning: 'sun',
  noon: 'peach',
  evening: 'sky',
  night: 'lilac',
} as const satisfies Record<string, TintName>;
