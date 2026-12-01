export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 12, md: 16, lg: 24, xl: 32, pill: 999 } as const;

/** Every interactive control is at least 56dp x 56dp (design.md section 4). */
export const MIN_TOUCH = 56;

/**
 * Soft, wide shadows for the light theme. On the charcoal night theme a shadow is invisible, so
 * cards there are separated by a hairline edge and a lighter surface instead.
 */
export const elevation = {
  card: {
    elevation: 1,
    shadowColor: '#2A3A10',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  raised: {
    elevation: 4,
    shadowColor: '#2A3A10',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  bar: {
    elevation: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
} as const;

/** Fill the parent absolutely (replaces StyleSheet.absoluteFillObject, removed in React Native 0.88). */
export const ABS = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
