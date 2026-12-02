import type { TextStyle } from 'react-native';
import { colors } from './colors';

export const fonts = {
  regular: 'HindSiliguri-Regular',
  medium: 'HindSiliguri-Medium',
  semibold: 'HindSiliguri-SemiBold',
  bold: 'HindSiliguri-Bold',
} as const;

/**
 * Hind Siliguri, the Bangla UI face most people in Bangladesh already read every day. Headings use
 * SemiBold rather than Bold so screens feel calm; only big numbers stay Bold.
 *
 * Every Bangla style sets lineHeight at 1.4x to 1.5x the font size and includeFontPadding:false,
 * so matras and conjuncts (ী ূ ৈ ৌ ্র) are not clipped on Android (design.md section 3.2).
 */
const base: TextStyle = { includeFontPadding: false, color: colors.onSurface };

export const typography = {
  headlineLarge: { ...base, fontFamily: fonts.semibold, fontSize: 28, lineHeight: 40 },
  headlineMedium: { ...base, fontFamily: fonts.semibold, fontSize: 22, lineHeight: 31 },
  headlineSmall: { ...base, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28 },
  titleLarge: { ...base, fontFamily: fonts.semibold, fontSize: 19, lineHeight: 27 },
  titleMedium: { ...base, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23 },
  bodyLarge: { ...base, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyMedium: {
    ...base,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.onSurfaceVariant,
  },
  caption: {
    ...base,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.onSurfaceVariant,
  },
  labelLarge: {
    ...base,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.onPrimary,
  },
  numberLarge: {
    ...base,
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 42,
    color: colors.primary,
  },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

/**
 * Each weight is its own font file, so a fontWeight must pick the matching file. Android would
 * otherwise smear the Regular file into a fake bold.
 */
export function fontForWeight(weight: TextStyle['fontWeight']): string | undefined {
  switch (String(weight)) {
    case '100':
    case '200':
    case '300':
    case '400':
    case 'normal':
      return fonts.regular;
    case '500':
      return fonts.medium;
    case '600':
      return fonts.semibold;
    case '700':
    case '800':
    case '900':
    case 'bold':
      return fonts.bold;
    default:
      return undefined;
  }
}
