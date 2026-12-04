import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { Text } from './Text';

interface Props {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

const OFF = colors.surfaceContainerHighest;
const ON = colors.primary;

/**
 * implementation-guide AnimatedSwitch: a 56x32 capsule track with a 24dp white thumb that springs
 * across after a 40ms tactile delay while the track fades from grey to emerald over 320ms. The whole
 * row is at least 56dp tall and tappable, not only the switch itself.
 */
export function AnimatedSwitch({ value, disabled }: { value: boolean; disabled?: boolean }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    const next = value ? 1 : 0;
    p.value = reduce
      ? next
      : withDelay(40, withTiming(next, { duration: 320 }));
  }, [value, reduce, p]);
  const thumbX = useSharedValue(value ? 24 : 0);
  useEffect(() => {
    const next = value ? 24 : 0;
    thumbX.value = reduce
      ? next
      : withDelay(40, withSpring(next, { damping: 14, stiffness: 180 }));
  }, [value, reduce, thumbX]);
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], [OFF, ON]),
  }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: thumbX.value }] }));
  return (
    <Animated.View style={[styles.track, track, disabled && { opacity: 0.5 }]}>
      <Animated.View style={[styles.thumb, thumb]} />
    </Animated.View>
  );
}

export function Switch56({ value, onValueChange, label, hint, disabled }: Props) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{
        minHeight: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 4,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleMedium">{label}</Text>
        {hint ? <Text variant="bodyMedium">{hint}</Text> : null}
      </View>
      {/* The row is the control for screen readers; the switch is only its picture. */}
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <AnimatedSwitch value={value} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 56, height: 32, borderRadius: 9999, padding: 4 },
  thumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainerLowest,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
});
