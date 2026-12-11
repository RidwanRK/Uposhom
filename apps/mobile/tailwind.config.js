/* eslint-disable */ // CommonJS config consumed by Metro and Tailwind
const { colorTokens: c } = require('./src/theme/colorTokens');

/**
 * gluestack-ui components (src/components/ui) style themselves with shadcn-style semantic names
 * (primary, primary-foreground, border, muted ...). They are mapped onto the design.md roles here, so
 * colorTokens.js stays the single source of truth.
 */
const semantic = {
  primary: { DEFAULT: c.primary, foreground: c.onPrimary, dark: c.primaryDark },
  secondary: { DEFAULT: c.secondary, foreground: c.onSecondary },
  destructive: { DEFAULT: c.emergency, foreground: c.onEmergency },
  accent: { DEFAULT: c.tintMint, foreground: c.onTintMint },
  muted: { DEFAULT: c.surfaceContainer, foreground: c.onSurfaceVariant },
  card: { DEFAULT: c.surface, foreground: c.onSurface },
  popover: { DEFAULT: c.surface, foreground: c.onSurface },
  background: c.background,
  foreground: c.onSurface,
  border: c.outlineVariant,
  input: c.outline,
  ring: c.primary,
  typography: c.onSurface,
  indicator: { primary: c.primary, info: c.primary },
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Single light theme (design.md: high-contrast light mode): never follow the system dark mode.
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
        headline: ['HindSiliguri-SemiBold'],
        'headline-bold': ['HindSiliguri-Bold'],
        mono: ['HindSiliguri-SemiBold'],
        'mono-bold': ['HindSiliguri-Bold'],
      },
      // design.md "Shapes".
      borderRadius: { sm: '10px', DEFAULT: '14px', md: '14px', lg: '16px', xl: '20px' },
      // 56dp touch targets everywhere (design.md section 4).
      minHeight: { touch: '56px' },
      minWidth: { touch: '56px' },
      boxShadow: {
        xs: '0px 1px 2px rgba(26, 28, 27, 0.05)',
        'soft-4': '0px 8px 24px -6px rgba(26, 28, 27, 0.10)',
      },
    },
  },
  plugins: [],
};
