export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
/** Generous, soft corners: nothing on screen has a sharp edge. */
export const radius = { sm: 12, md: 16, lg: 24, xl: 32, pill: 999 } as const;

/** Every interactive control is at least 56dp x 56dp (design.md section 4). */
export const MIN_TOUCH = 56;

/**
 * Barely-there, green-tinted shadows: cards rest on the page like paper rather than hovering over
 * it. Android tints elevation shadows with shadowColor from API 28.
 */
export const elevation = {
  card: {
    elevation: 1,
    shadowColor: '#0E3B31',
    shadowOpacity: 0.05,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  raised: {
    elevation: 4,
    shadowColor: '#0E3B31',
    shadowOpacity: 0.1,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
  },
  bar: {
    elevation: 8,
    shadowColor: '#0E3B31',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -2 },
  },
} as const;

/** Fill the parent absolutely (replaces StyleSheet.absoluteFillObject, removed in React Native 0.88). */
export const ABS = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
