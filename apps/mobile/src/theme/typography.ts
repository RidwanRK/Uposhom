import type { TextStyle } from 'react-native';
import { colors } from './colors';

/**
 * design.md "Typography": one family, Hind Siliguri, for a calm and consistent voice in both
 * scripts. Hierarchy comes from size, weight and tight tracking on headlines, not from a second
 * display face. Numbers (times, doses, percentages, lab values) use tabular figures of the same
 * family, so they line up without a monospace look.
 */
export const fonts = {
  regular: 'HindSiliguri-Regular',
  medium: 'HindSiliguri-Medium',
  semibold: 'HindSiliguri-SemiBold',
  bold: 'HindSiliguri-Bold',
  headline: 'HindSiliguri-SemiBold',
  headlineBold: 'HindSiliguri-Bold',
  mono: 'HindSiliguri-SemiBold',
  monoBold: 'HindSiliguri-Bold',
} as const;

/**
 * Every style sets includeFontPadding:false and an explicit lineHeight, so Bangla matras and
 * conjuncts (ী ূ ৈ ৌ ্র) are not clipped on Android.
 */
const base: TextStyle = { includeFontPadding: false, color: colors.onSurface };
const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

export const typography = {
  /** display-lg-mobile: greetings and hero titles. */
  displayLarge: {
    ...base,
    fontFamily: fonts.headlineBold,
    fontSize: 26,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  /** headline-lg: screen titles. */
  headlineLarge: {
    ...base,
    fontFamily: fonts.headlineBold,
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: -0.4,
  },
  /** headline-md: section headers. */
  headlineMedium: {
    ...base,
    fontFamily: fonts.headline,
    fontSize: 18,
    lineHeight: 26,
    letterSpacing: -0.2,
  },
  headlineSmall: {
    ...base,
    fontFamily: fonts.headline,
    fontSize: 17,
    lineHeight: 25,
    letterSpacing: -0.1,
  },
  /** title-lg */
  titleLarge: { ...base, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  /** title-md */
  titleMedium: { ...base, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },
  /** body-lg */
  bodyLarge: { ...base, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  /** body-md */
  bodyMedium: {
    ...base,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
  },
  /** Small supporting text (between body-md and label-sm). */
  caption: {
    ...base,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
  },
  /** label-lg: buttons and strong labels. */
  labelLarge: {
    ...base,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.onPrimary,
  },
  /** label-sm: pills, badges and tab labels. */
  labelSmall: {
    ...base,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.onSurfaceVariant,
  },
  /** mono-lg: big counts, adherence and lab values. */
  numberLarge: {
    ...base,
    ...tabular,
    fontFamily: fonts.headlineBold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: colors.primary,
  },
  /** mono-sm: dose times, strengths and prices in pills. */
  monoSmall: { ...base, ...tabular, fontFamily: fonts.mono, fontSize: 12, lineHeight: 17 },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;


/**
 * Each weight is its own font file, so a fontWeight must pick the matching Hind Siliguri file.
 * Android would otherwise smear the Regular file into a fake bold.
 */
export function fontForWeight(
  weight: TextStyle['fontWeight'],
  fontFamily?: string,
): string | undefined {
  const w = String(weight);
  const heavy = w === '700' || w === '800' || w === '900' || w === 'bold';
  const known = heavy || ['100', '200', '300', '400', '500', '600', 'normal'].includes(w);
  if (!known) return undefined;
  void fontFamily;
  if (heavy) return fonts.bold;
  if (w === '600') return fonts.semibold;
  if (w === '500') return fonts.medium;
  return fonts.regular;
}
