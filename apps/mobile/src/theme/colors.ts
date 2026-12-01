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
 * Soft pastel tints for icon tiles, quick actions and list cards. Each `fg` is at least 4.5:1 on its
 * `bg`, so it can carry an icon or a short label.
 */
export const tints = {
  mint: { bg: '#E3F4EC', fg: '#136B58' },
  sky: { bg: '#E3EFFC', fg: '#2B67A8' },
  peach: { bg: '#FDEBDD', fg: '#9C4413' },
  rose: { bg: '#FCE7EA', fg: '#B03043' },
  lilac: { bg: '#ECE8FB', fg: '#5644B8' },
  sun: { bg: '#FFF3D6', fg: '#8A5700' },
} as const;

export type TintName = keyof typeof tints;

/** Rotating tints for lists of people or items, so neighbouring cards are easy to tell apart. */
export const TINT_CYCLE: TintName[] = ['sky', 'peach', 'mint', 'lilac', 'sun', 'rose'];
