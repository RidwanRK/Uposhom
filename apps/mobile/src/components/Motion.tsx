import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { radius } from '../theme/spacing';

/**
 * Motion primitives from design.md "Motion & Micro-interaction": the spring press, the entering
 * card, the pulsing live dot and the shimmer / meter progress bars. All of them fall back to an
 * instant change when reduced motion is on.
 */

/** scale(0.96) while pressed, springing back on release. */
export function usePressScale(enabled = true) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const on = enabled && !reduce;
  return {
    style,
    onPressIn: () => {
      if (on)
        scale.value = withTiming(motion.press.scale, {
          duration: motion.press.duration,
          easing: motion.press.easing,
        });
    },
    onPressOut: () => {
      if (on) scale.value = withSpring(1, { damping: 12, stiffness: 260 });
    },
  };
}

type PressableScaleProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** A Pressable with the design.md spring press. */
export function PressableScale({ style, onPressIn, onPressOut, ...rest }: PressableScaleProps) {
  const press = usePressScale(!rest.disabled);
  return (
    <Animated.View style={[press.style, flexOf(style)]}>
      <Pressable
        {...rest}
        style={style}
        onPressIn={(e: GestureResponderEvent) => {
          press.onPressIn();
          onPressIn?.(e);
        }}
        onPressOut={(e: GestureResponderEvent) => {
          press.onPressOut();
          onPressOut?.(e);
        }}
      />
    </Animated.View>
  );
}

/** Carry flex sizing to the animated wrapper so a pressable in a row still stretches. */
export function flexOf(style: StyleProp<ViewStyle>): ViewStyle | null {
  const flat = StyleSheet.flatten(style);
  if (!flat) return null;
  const { flex, flexGrow, flexShrink, flexBasis, alignSelf, width, minWidth } = flat;
  const picked = { flex, flexGrow, flexShrink, flexBasis, alignSelf, width, minWidth };
  // Leave unset keys out: an explicit undefined would override the wrapper's own alignSelf.
  return Object.fromEntries(Object.entries(picked).filter(([, v]) => v != null)) as ViewStyle;
}

/** Cards entering: fade up 10dp over 320ms (surface-enter). `index` staggers a list. */
export function Enter({
  children,
  index = 0,
  style,
}: {
  children: ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const base = FadeInDown.duration(motion.surfaceEnter.duration)
    .delay(Math.min(index, 6) * 50)
    .easing(motion.surfaceEnter.easing);
  return (
    <Animated.View
      style={style}
      // Web (browser preview) keeps the stock preset: Reanimated turns withInitialValues into a custom
      // keyframe there, and when that finishes it pins the element with position: absolute, so it no
      // longer takes up space and the sections below slide up over it.
      entering={
        Platform.OS === 'web'
          ? base
          : base.withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] })
      }
    >
      {children}
    </Animated.View>
  );
}

/** A live signal (sync on, unacknowledged miss): a dot with a ring pulsing 1.0 to 1.45. */
export function PulseDot({ color = colors.taken, size = 8 }: { color?: string; size?: number }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    p.value = withRepeat(
      withTiming(1, { duration: motion.pulse.duration, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [reduce, p]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.75 * (1 - p.value),
    transform: [{ scale: 1 + (motion.pulse.scale - 1) * 2 * p.value }],
  }));
  return (
    <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={[
          { position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: color },
          ring,
        ]}
      />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

/** loading-linear: a 4dp capsule with a shimmer sweeping across while something syncs. */
export function ShimmerBar({
  color = colors.primaryContainer,
  track = colors.surfaceContainerHigh,
  height = 4,
  label,
}: {
  color?: string;
  track?: string;
  height?: number;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  useEffect(() => {
    if (reduce || !w) return;
    x.value = 0;
    x.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      false,
    );
  }, [reduce, w, x]);
  const bar = useAnimatedStyle(() => ({
    transform: [{ translateX: -w / 3 + x.value * (w + w / 3) }],
  }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height, borderRadius: radius.pill, backgroundColor: track, overflow: 'hidden' }}
    >
      <Animated.View
        style={[
          { width: '33%', height: '100%', borderRadius: radius.pill, backgroundColor: color },
          reduce ? { width: '100%', opacity: 0.5 } : bar,
        ]}
      />
    </View>
  );
}

/** loading-meter: a capsule bar that sweeps to `value` (0-1) on mount and on change. */
export function Meter({
  value,
  color = colors.taken,
  track = colors.surfaceContainerHigh,
  height = 10,
}: {
  value: number;
  color?: string;
  track?: string;
  height?: number;
}) {
  const reduce = useReducedMotion();
  const v = Math.max(0, Math.min(1, value));
  const p = useSharedValue(reduce ? v : 0);
  useEffect(() => {
    p.value = reduce
      ? v
      : withDelay(
          motion.ringSweep.delay,
          withTiming(v, { duration: motion.ringSweep.duration, easing: motion.ringSweep.easing }),
        );
  }, [v, reduce, p]);
  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <View
      style={{ height, borderRadius: radius.pill, backgroundColor: track, overflow: 'hidden' }}
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[{ height: '100%', borderRadius: radius.pill, backgroundColor: color }, fill]}
      />
    </View>
  );
}

/** Checkmark pop for a status that just turned to taken. */
export function usePop(trigger: unknown) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduce) return;
    s.value = withSequence(
      withTiming(0.85, { duration: 80 }),
      withTiming(1, {
        duration: motion.pillMorph.duration,
        easing: motion.pillMorph.easing,
      }),
    );
  }, [trigger, reduce, s]);
  return useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
}

/**
 * Delayed content transition (filters and tab panels): when `value` changes the current panel fades
 * out and drops 6dp over 160ms, then `shown` swaps and the new panel fades up over 320ms. Pair it
 * with a sliding pill that moves at once. Returns the value to render and the panel's style.
 */
export function useDelayedSwap<T>(value: T) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (Object.is(value, shown)) return;
    if (reduce) {
      setShown(value);
      return;
    }
    fade.value = withTiming(0, { duration: 160 });
    const timer = setTimeout(() => {
      setShown(value);
      fade.value = withTiming(1, {
        duration: motion.surfaceEnter.duration,
        easing: motion.slide.easing,
      });
    }, 160);
    return () => clearTimeout(timer);
    // `shown` is left out on purpose: only a new `value` starts a transition.
  }, [value, reduce, fade]);
  const style = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateY: (1 - fade.value) * 8 }],
  }));
  return { shown, style };
}
