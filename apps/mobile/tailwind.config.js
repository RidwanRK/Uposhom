/* eslint-disable */ // CommonJS config consumed by Metro and Tailwind
const { colorTokens: c } = require('./src/theme/colorTokens');

/**
 * gluestack-ui components (src/components/ui) style themselves with shadcn-style semantic names
 * (primary, primary-foreground, border, muted ...). They are mapped onto the Uposhom palette here, so
 * colorTokens.js stays the single source of truth and the theme does not change.
 */
const semantic = {
  primary: { DEFAULT: c.primary, foreground: c.onPrimary, dark: c.primaryDark },
  secondary: { DEFAULT: c.primaryContainer, foreground: c.onPrimaryContainer },
  destructive: { DEFAULT: c.emergency, foreground: c.onError },
  accent: { DEFAULT: c.mintTint, foreground: c.onPrimaryContainer },
  muted: { DEFAULT: c.surfaceVariant, foreground: c.onSurfaceVariant },
  card: { DEFAULT: c.surface, foreground: c.onSurface },
  popover: { DEFAULT: c.surface, foreground: c.onSurface },
  background: c.background,
  foreground: c.onSurface,
  border: c.outlineSoft,
  input: c.outline,
  ring: c.primary,
  typography: c.onSurface,
  indicator: { primary: c.primary, info: c.primary },
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Single light theme (design.md section 8): never follow the system dark mode.
  darkMode: 'class',
  theme: {
    extend: {
      colors: { ...c, ...semantic },
      fontFamily: {
        sans: ['HindSiliguri-Regular'],
        bn: ['HindSiliguri-Regular'],
        'bn-medium': ['HindSiliguri-Medium'],
        'bn-semibold': ['HindSiliguri-SemiBold'],
        'bn-bold': ['HindSiliguri-Bold'],
      },
      // 56dp touch targets everywhere (design.md section 4).
      minHeight: { touch: '56px' },
      minWidth: { touch: '56px' },
      boxShadow: {
        xs: '0px 1px 2px rgba(14, 59, 49, 0.06)',
        'soft-4': '0px 8px 18px rgba(14, 59, 49, 0.14)',
      },
    },
  },
  plugins: [],
};
