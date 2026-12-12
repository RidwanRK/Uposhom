import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { Text } from './Text';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** 'onDark' sits on an emerald panel: frosted track, white pill for the chosen option. */
  tone?: 'light' | 'onDark';
  /** A slimmer bar (40dp segments, touch area a little taller) for filters above a dense list; options size to their label. */
  compact?: boolean;
}

/**
 * design.md tabs-horizontal: a soft stone track with a white raised segment that glides to the chosen option (40ms tactile delay, then 360ms). Each option is 56dp tall.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tone = 'light',
  compact = false,
}: Props<T>) {
  const dark = tone === 'onDark';
  const reduce = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const target = layouts[value];

  useEffect(() => {
    if (!target) return;
    const first = w.value === 0;
    if (reduce || first) {
      x.value = target.x;
      w.value = target.width;
      return;
    }
    const cfg = { duration: motion.slide.duration, easing: motion.slide.easing };
    x.value = withDelay(motion.slide.delay, withTiming(target.x, cfg));
    w.value = withDelay(motion.slide.delay, withTiming(target.width, cfg));
  }, [target?.x, target?.width, reduce, x, w, target]);

  const pill = useAnimatedStyle(() => ({
    width: w.value,
    transform: [{ translateX: x.value }],
    opacity: w.value ? 1 : 0,
  }));

  return (
    <View
      style={[styles.track, dark && styles.trackDark]}
      accessibilityRole="tablist"
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.pill, dark ? styles.pillDark : styles.pillLight, pill]}
      />
      {options.map((o) => {
        const selected = o.value === value;
        const fg = selected
          ? dark
            ? colors.primary
            : colors.onSurface
          : dark
            ? colors.onPrimary
            : colors.onSurfaceVariant;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            onLayout={(e) => {
              const { x: lx, width } = e.nativeEvent.layout;
              setLayouts((prev) =>
                prev[o.value]?.x === lx && prev[o.value]?.width === width
                  ? prev
                  : { ...prev, [o.value]: { x: lx, width } },
              );
            }}
            hitSlop={compact ? { top: 8, bottom: 8 } : undefined}
            style={[styles.seg, compact && styles.segCompact]}
          >
            <Text
              variant="labelLarge"
              // The segment's full width: shrunk to the label, Android wraps Bangla and hides a word.
              style={{
                color: fg,
                alignSelf: 'stretch',
                textAlign: 'center',
                fontWeight: selected ? '600' : '500',
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
    backgroundColor: colors.surfaceContainer,
  },
  trackDark: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  pill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: radius.sm,
  },
  pillLight: {
    backgroundColor: colors.surfaceContainerLowest,
    shadowColor: '#1A1C1B',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  pillDark: { backgroundColor: colors.surfaceContainerLowest },
  seg: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segCompact: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 40,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
