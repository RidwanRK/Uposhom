/* global module */
// Single source of truth for the colour tokens: design.md "Colors" (Botanical Emerald Care).
// Plain CommonJS so tailwind.config.js can require it; src/theme/colors.ts re-exports it typed.
//
// Names are the design.md roles in camelCase (on-primary -> onPrimary, tint-sun -> tintSun). A few
// older names stay as aliases of a design role so existing screens keep their meaning; each alias
// says which role it points at.
const design = {
  primary: '#00614F',
  onPrimary: '#FFFFFF',
  primaryContainer: '#0D7C66',
  onPrimaryContainer: '#BBFFE9',
  secondary: '#9E4300',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#FF8843',
  onSecondaryContainer: '#692B00',
  tertiary: '#00647D',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#007F9D',
  onTertiaryContainer: '#FAFDFF',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
  background: '#F6FAF7',
  onBackground: '#181D1B',
  surfaceDim: '#D7DBD8',
  surfaceBright: '#F6FAF7',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F0F5F1',
  surfaceContainer: '#EBEFEB',
  surfaceContainerHigh: '#E5E9E6',
  surfaceContainerHighest: '#DFE3E0',
  onSurface: '#181D1B',
  surfaceVariant: '#D9E5DF',
  onSurfaceVariant: '#3E4945',
  outline: '#6E7A75',
  outlineVariant: '#BDC9C4',

  // Clinical states: reserved for dose and alert status, never decoration.
  taken: '#006C4B',
  onTaken: '#FFFFFF',
  takenSoft: '#D7F9E9',
  onTakenSoft: '#003825',
  snooze: '#B45309',
  onSnooze: '#FFFFFF',
  snoozeSoft: '#FEF3C7',
  onSnoozeSoft: '#78350F',
  skip: '#3E4945',
  skipSoft: '#DFE3E0',
  emergency: '#BA1A1A',
  onEmergency: '#FFFFFF',
  emergencySoft: '#FFDAD6',
  onEmergencySoft: '#690005',

  // Pastel tile pairs: meal-time buckets, quick actions and family member cards.
  tintSun: '#FFF3D1',
  onTintSun: '#7C4A00',
  tintPeach: '#FFE6D8',
  onTintPeach: '#9A3412',
  tintSky: '#DFF1FF',
  onTintSky: '#00527A',
  tintLilac: '#EFE8FF',
  onTintLilac: '#5236A8',
  tintMint: '#DDF7EC',
  onTintMint: '#005138',
  tintRose: '#FFE4EA',
  onTintRose: '#9E1B3B',
};

const colorTokens = {
  ...design,
  // design.md `surface` is the page tone (#F6FAF7, same as background); in this app `surface` is
  // the card and sheet fill, which design.md calls surface-container-lowest.
  surface: design.surfaceContainerLowest,
  primaryDark: '#004D3F', // pressed primary and the dark toast (white text 10.6:1)
  outlineSoft: design.outlineVariant, // card edges and dividers
  mintTint: design.tintMint,
  sand: design.tintSun, // warm accent drawn on the emerald hero panels
  sandSoft: design.tintSun,
  amberSoft: design.snoozeSoft,
  dangerSoft: design.emergencySoft,
};

module.exports = { colorTokens };
