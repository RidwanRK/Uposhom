/* global module */
// Single source of truth for the colour tokens (design.md section 2).
// Plain CommonJS so tailwind.config.js can require it; src/theme/colors.ts re-exports it typed.
//
// Two palettes of one system: a charcoal night theme (the default) and a warm paper light theme.
// Both share one lime accent. Rules that keep them in step:
//   - `primary` is a FILL (buttons, selected chips, the feature card). Text on it is `onPrimary` (ink).
//   - `accent` is the lime / olive used as a FOREGROUND (links, icons, active labels) on `surface`
//     and `background`. Lime on white would fail contrast, so in light mode it is a deep olive.
//   - `surface` is the card colour, `surfaceHigh` sits on a card, `surfaceVariant` is a track or chip.
// Contrast (WCAG): onSurface on surface 14:1 in both; onSurfaceVariant on surface 6.5:1 or better;
// onPrimary on primary 12:1; accent on surface 7:1 dark, 6:1 light.
const darkTokens = {
  // Palette supplied by the design owner: primary #D5F39F, background #252624, surface #30332C,
  // surface-secondary #40413F, surface-muted / border #565A4F, text #F5F6F1 / #C9CCC4 / #9FA397.
  primary: '#D5F39F',
  onPrimary: '#16200A',
  primaryDark: '#3E4A2C',
  primaryContainer: '#3E4A2C',
  onPrimaryContainer: '#D5F39F',
  accent: '#D5F39F',
  mintTint: '#2F3728',
  secondary: '#D5F39F',
  onSecondary: '#16200A',
  tertiary: '#FFB784', // urgent amber
  onTertiary: '#2B1200',
  error: '#FF7B72', // 999 emergency
  onError: '#2B0A08',
  background: '#252624',
  onBackground: '#F5F6F1',
  surface: '#30332C',
  surfaceHigh: '#40413F',
  onSurface: '#F5F6F1',
  surfaceVariant: '#40413F',
  onSurfaceVariant: '#C9CCC4',
  textMuted: '#9FA397',
  outline: '#565A4F',
  outlineSoft: '#464A40',
  inverseSurface: '#F5F6F1',
  onInverseSurface: '#16200A',
  glow: '#718755', // the olive light behind a screen's top edge
  sand: '#C9DD94', // soft olive accent for decoration
  sandSoft: '#30332C',
  taken: '#86DBA3',
  onTaken: '#0C2616',
  snooze: '#FFB784',
  skip: '#9FA397',
  emergency: '#FF7B72',
  amberSoft: '#3D3226',
  dangerSoft: '#3E2B29',
  scrim: 'rgba(0,0,0,0.62)',
  glass: 'rgba(255,255,255,0.09)', // frosted tiles over the glow
  glassBorder: 'rgba(255,255,255,0.14)',
  takenSoft: '#2D3F31',
  skipSoft: '#40413F',
};

const lightTokens = {
  primary: '#D5F39F',
  onPrimary: '#141A0A',
  primaryDark: '#C3E85C',
  primaryContainer: '#E6F5B6',
  onPrimaryContainer: '#27360A',
  accent: '#44640C',
  mintTint: '#EBF3D4',
  secondary: '#44640C',
  onSecondary: '#FFFFFF',
  tertiary: '#A84600',
  onTertiary: '#FFFFFF',
  error: '#C62828',
  onError: '#FFFFFF',
  background: '#F2F4EB',
  onBackground: '#161A12',
  surface: '#FFFFFF',
  surfaceHigh: '#F5F7EE',
  onSurface: '#161A12',
  surfaceVariant: '#E7EADD',
  onSurfaceVariant: '#565D4D',
  textMuted: '#6B7262',
  outline: '#A9B09A',
  outlineSoft: '#E1E5D4',
  inverseSurface: '#161A12',
  onInverseSurface: '#F1F3EC',
  glow: '#CBEE72',
  sand: '#8FA84A',
  sandSoft: '#F6F9E8',
  taken: '#1D7A43',
  onTaken: '#FFFFFF',
  snooze: '#A84600',
  skip: '#5E665B',
  emergency: '#C62828',
  amberSoft: '#FFEEDD',
  dangerSoft: '#FDE7E6',
  scrim: 'rgba(18,22,10,0.5)',
  glass: 'rgba(255,255,255,0.72)',
  glassBorder: 'rgba(22,26,18,0.08)',
  takenSoft: '#DDF3E6',
  skipSoft: '#ECEFE6',
};

/** Tailwind (NativeWind) only needs one set of names; the app itself reads colours through colors.ts. */
const colorTokens = darkTokens;

module.exports = { colorTokens, darkTokens, lightTokens };
