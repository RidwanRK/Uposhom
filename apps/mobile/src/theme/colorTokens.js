/* global module */
// Single source of truth for the colour tokens: design.md "Colors" (Evergreen & Ivory).
// Plain CommonJS so tailwind.config.js can require it; src/theme/colors.ts re-exports it typed.
//
// Names are the design.md roles in camelCase (on-primary -> onPrimary, tint-sun -> tintSun). A few
// older names stay as aliases of a design role so existing screens keep their meaning; each alias
// says which role it points at.
const design = {
  // Evergreen: deep, quiet green for trust, primary actions and the active state.
  primary: '#1F4A3D',
  onPrimary: '#FFFFFF',
  primaryContainer: '#2E5E4F',
  onPrimaryContainer: '#DCEAE3',
  // Champagne bronze: a sparing warm accent (highlights, premium, "due now").
  secondary: '#8A6A3E',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#E9DCC4',
  onSecondaryContainer: '#4A3518',
  // Slate: information, lab insights, "later today".
  tertiary: '#3D5A6C',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#55748A',
  onTertiaryContainer: '#F6F9FB',
  error: '#B3261E',
  onError: '#FFFFFF',
  errorContainer: '#F8E5E2',
  onErrorContainer: '#7A1712',
  // Warm ivory canvas with stone steps; white cards sit on it with hairline edges.
  background: '#F7F5F0',
  onBackground: '#1A1C1B',
  surfaceDim: '#D6D1C7',
  surfaceBright: '#FBFAF7',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F2EFE9',
  surfaceContainer: '#ECE8E1',
  surfaceContainerHigh: '#E5E1D9',
  surfaceContainerHighest: '#DDD8CF',
  onSurface: '#1A1C1B',
  surfaceVariant: '#ECE8E1',
  onSurfaceVariant: '#5B5F5C',
  outline: '#8C908B',
  outlineVariant: '#E3DFD7',

  // Clinical states: reserved for dose and alert status, never decoration.
  taken: '#2E6B4F',
  onTaken: '#FFFFFF',
  takenSoft: '#E4EFE8',
  onTakenSoft: '#173D2B',
  snooze: '#9A6416',
  onSnooze: '#FFFFFF',
  snoozeSoft: '#F6EEDD',
  onSnoozeSoft: '#5C3B0B',
  skip: '#5B5F5C',
  skipSoft: '#ECE8E1',
  emergency: '#B3261E',
  onEmergency: '#FFFFFF',
  emergencySoft: '#F8E5E2',
  onEmergencySoft: '#6E130E',

  // Muted tile pairs: meal-time buckets, quick actions and family member cards. Low-chroma, so
  // they tell neighbours apart without turning the screen into a sticker sheet.
  tintSun: '#F4EEE1',
  onTintSun: '#6E5320',
  tintPeach: '#F4EBE5',
  onTintPeach: '#7E4429',
  tintSky: '#E9EEF1',
  onTintSky: '#2E4D60',
  tintLilac: '#EEECF2',
  onTintLilac: '#4A4366',
  tintMint: '#E7EFEA',
  onTintMint: '#1F4A3D',
  tintRose: '#F4E9EB',
  onTintRose: '#7A3341',
};

const colorTokens = {
  ...design,
  // design.md `surface` is the page tone (#F6FAF7, same as background); in this app `surface` is
  // the card and sheet fill, which design.md calls surface-container-lowest.
  surface: design.surfaceContainerLowest,
  primaryDark: '#163A30', // pressed primary and the dark toast
  outlineSoft: design.outlineVariant, // card edges and dividers
  mintTint: design.tintMint,
  sand: design.secondaryContainer, // champagne accent on dark evergreen panels
  sandSoft: design.tintSun,
  amberSoft: design.snoozeSoft,
  dangerSoft: design.emergencySoft,
};

module.exports = { colorTokens };
