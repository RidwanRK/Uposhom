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
 * design.md "Shapes": restrained, consistent corners. Cards 20 (xl), nested tiles and inputs 14 (md)
 * to 16 (lg), buttons 14, small chips 10 (sm); status pills and progress bars stay full capsules.
 */
export const radius = { sm: 10, md: 14, lg: 16, xl: 20, pill: 9999 } as const;

/** Every interactive control is at least 56dp tall (design.md touch-min). */
export const MIN_TOUCH = 56;

/** Room under scrolling content so the last card clears the floating dock (design.md: 96px). */
export const DOCK_CLEARANCE = 96;

/** The hairline card edge: 1dp in outline-variant (design.md "Elevation & Depth"). */
export const BORDER_WIDTH = 1;

/**
 * design.md "Elevation & Depth": neutral, barely-there shadows. Depth mostly comes from the white
 * card on the ivory page and its hairline edge; shadows only lift what floats (sheets, the dock).
 */
export const elevation = {
  card: {
    elevation: 1,
    shadowColor: '#1A1C1B',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  raised: {
    elevation: 4,
    shadowColor: '#1A1C1B',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  bar: {
    elevation: 8,
    shadowColor: '#1A1C1B',
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
} as const;

/** Fill the parent absolutely (replaces StyleSheet.absoluteFillObject, removed in React Native 0.88). */
export const ABS = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
