import type { TextStyle } from 'react-native';
import { colors, themed } from './colors';

export const fonts = {
  regular: 'NotoSansBengali-Regular',
  medium: 'NotoSansBengali-Medium',
  semibold: 'NotoSansBengali-SemiBold',
  bold: 'NotoSansBengali-Bold',
} as const;

/**
 * Every Bangla style sets lineHeight at 1.35x to 1.45x the font size and includeFontPadding:false,
 * so matras and conjuncts (ী ূ ৈ ৌ ্র) are not clipped on Android (design.md section 3.2).
 *
 * Headlines use the Regular and Medium cuts at a large size: a light, open voice rather than heavy
 * bold. Letter spacing stays at zero because tightening Bangla joins conjuncts into each other.
 */
export const typography = themed(() => {
  const base: TextStyle = { includeFontPadding: false, color: colors.onSurface };
  return {
    display: { ...base, fontFamily: fonts.regular, fontSize: 40, lineHeight: 56 },
    headlineLarge: { ...base, fontFamily: fonts.medium, fontSize: 30, lineHeight: 42 },
    headlineMedium: { ...base, fontFamily: fonts.medium, fontSize: 24, lineHeight: 34 },
    headlineSmall: { ...base, fontFamily: fonts.medium, fontSize: 20, lineHeight: 28 },
    titleLarge: { ...base, fontFamily: fonts.semibold, fontSize: 18, lineHeight: 26 },
    titleMedium: { ...base, fontFamily: fonts.medium, fontSize: 16, lineHeight: 23 },
    bodyLarge: { ...base, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
    bodyMedium: {
      ...base,
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
    caption: {
      ...base,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
    },
    labelLarge: {
      ...base,
      fontFamily: fonts.semibold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.onPrimary,
    },
    numberLarge: {
      ...base,
      fontFamily: fonts.medium,
      fontSize: 32,
      lineHeight: 44,
      color: colors.accent,
    },
  } satisfies Record<string, TextStyle>;
});

export type TypographyVariant =
  | 'display'
  | 'headlineLarge'
  | 'headlineMedium'
  | 'headlineSmall'
  | 'titleLarge'
  | 'titleMedium'
  | 'bodyLarge'
  | 'bodyMedium'
  | 'caption'
  | 'labelLarge'
  | 'numberLarge';
