import { Easing } from 'react-native-reanimated';

/**
 * design.md "Motion & Micro-interaction". Every continuous or decorative animation checks
 * useReducedMotion() from react-native-reanimated and collapses to an instant change when the
 * person has asked for less motion.
 */
export const motion = {
  /** Spring press: scale(0.96) on tap. */
  press: { duration: 120, easing: Easing.bezier(0.2, 0.8, 0.2, 1), scale: 0.96 },
  /** Status pill morph (pending to taken) with a small overshoot. */
  pillMorph: { duration: 280, easing: Easing.bezier(0.34, 1.56, 0.64, 1) },
  /** Adherence ring and progress bar sweep on mount. */
  ringSweep: { duration: 750, delay: 100, easing: Easing.bezier(0.22, 1, 0.36, 1) },
  /** Cards and panels entering. */
  surfaceEnter: { duration: 320, easing: Easing.bezier(0.2, 0, 0, 1) },
  /** Sliding segment pill (tabs, filters, language): 40ms tactile delay, then glide. */
  slide: { delay: 40, duration: 360, easing: Easing.bezier(0.22, 1, 0.36, 1) },
  /** Live dot pulse: 1.0 to 1.45 scale with a fading ring. */
  pulse: { duration: 1400, scale: 1.45 },
} as const;
