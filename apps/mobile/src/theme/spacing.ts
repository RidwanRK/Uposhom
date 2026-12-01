export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** Every interactive control is at least 56dp x 56dp (design.md section 4). */
export const MIN_TOUCH = 56;

/** Soft, wide shadows: cards float gently instead of sitting on hard edges. */
export const elevation = {
  card: {
    elevation: 2,
    shadowColor: '#0E3B31',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  raised: {
    elevation: 6,
    shadowColor: '#0E3B31',
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  bar: {
    elevation: 10,
    shadowColor: '#0E3B31',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
} as const;

/** Fill the parent absolutely (replaces StyleSheet.absoluteFillObject, removed in React Native 0.88). */
export const ABS = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
