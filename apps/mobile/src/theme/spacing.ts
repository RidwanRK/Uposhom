/** design.md "Layout & Spacing": gutters, the 20dp page margin and the 56dp touch minimum. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  page: 20,
  touch: 56,
} as const;

/**
 * design.md "Shapes" (tactile squircles): cards 28 (xl), nested tiles and inputs 16 (md) to 20 (lg),
 * buttons, pills, progress bars and the dock full capsules.
 */
export const radius = { sm: 12, md: 16, lg: 20, xl: 28, pill: 9999 } as const;

/** Every interactive control is at least 56dp tall (design.md touch-min). */
export const MIN_TOUCH = 56;

/** Room under scrolling content so the last card clears the floating dock (design.md: 96px). */
export const DOCK_CLEARANCE = 96;

/** The soft card edge: 1.5dp in outline-variant (design.md "Elevation & Depth"). */
export const BORDER_WIDTH = 1.5;

/**
 * design.md "Elevation & Depth": emerald-tinted ambient shadows. Cards rest on rgba(0,97,79,0.08);
 * floating chrome (the dock and the action bar) on 0 12px 28px -6px rgba(0,97,79,0.18). Android
 * tints elevation shadows with shadowColor from API 28.
 */
export const elevation = {
  card: {
    elevation: 2,
    shadowColor: '#00614F',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  raised: {
    elevation: 6,
    shadowColor: '#00614F',
    shadowOpacity: 0.14,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
  },
  bar: {
    elevation: 12,
    shadowColor: '#00614F',
    shadowOpacity: 0.18,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
  },
} as const;

/** Fill the parent absolutely (replaces StyleSheet.absoluteFillObject, removed in React Native 0.88). */
export const ABS = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
