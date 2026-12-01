/* global module */
// Single source of truth for the colour tokens (design.md section 2 and 8).
// Plain CommonJS so tailwind.config.js can require it; src/theme/colors.ts re-exports it typed.
//
// Fresh forest green with warm sand accents and soft pastel tints. Every text pairing keeps WCAG AA
// or better: white on primary is 6.4:1, body text on the background 15:1, secondary text 8.2:1.
const colorTokens = {
  primary: '#136B58',
  onPrimary: '#FFFFFF',
  primaryDark: '#0E5546', // hero panels and pressed states (white text 8.1:1)
  primaryContainer: '#D7EFE6',
  onPrimaryContainer: '#073B30',
  mintTint: '#E9F6F0',
  secondary: '#2A6B5A',
  onSecondary: '#FFFFFF',
  tertiary: '#B33A00', // urgent amber
  onTertiary: '#FFFFFF',
  error: '#C62828', // 999 emergency
  onError: '#FFFFFF',
  background: '#F3F6F4',
  onBackground: '#17231F',
  surface: '#FFFFFF',
  onSurface: '#17231F',
  surfaceVariant: '#E8EFEB',
  onSurfaceVariant: '#3F4D49',
  outline: '#A9BCB6',
  outlineSoft: '#E1E9E5', // hairline card edges and dividers
  sand: '#F5D9A8', // warm accent for illustrations and decoration
  sandSoft: '#FFF6E8',
  taken: '#167347',
  snooze: '#B33A00',
  skip: '#566069',
  emergency: '#C62828',
  amberSoft: '#FFEFE3',
  dangerSoft: '#FDE8E8',
};

module.exports = { colorTokens };
