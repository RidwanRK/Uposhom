import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { ABS } from '../theme/spacing';
import { formatPercentBn, toBn } from '../utils/bangla';
import { Text } from './Text';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  /** 0-100, or null when nothing was due yet. */
  percent: number | null | undefined;
  size?: number;
  label?: string;
  /** White text and track, for an emerald panel. */
  onDark?: boolean;
  /**
   * Text in the middle instead of the percentage, e.g. '৪ / ৬' (design.md honest progress: taken
   * out of total, never "100% done" while doses remain).
   */
  center?: string;
}

/**
 * design.md loading-circular: the adherence ring sweeps to its value on mount and whenever it
 * changes (ring-sweep, 750ms after 100ms). Taken green when on track, snooze amber when behind; the
 * number is JetBrains Mono.
 */
export function AdherenceRing({
  percent,
  size = 80,
  label: labelProp,
  onDark,
  center,
}: Props) {
  const t = useT();
  const reduce = useReducedMotion();
  const label = labelProp ?? t('home.adherence');
  const stroke = Math.max(7, Math.round(size * 0.09));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent ?? 0));
  const good = p >= 80;
  const track = onDark ? 'rgba(255,255,255,0.22)' : colors.surfaceContainerHigh;
  const progress = onDark ? (good ? colors.onPrimary : colors.tintSun) : good ? colors.taken : colors.snooze;
  const fg = onDark ? colors.onPrimary : good ? colors.taken : colors.snooze;

  const sweep = useSharedValue(reduce ? p : 0);
  useEffect(() => {
    sweep.value = reduce
      ? p
      : withDelay(
          motion.ringSweep.delay,
          withTiming(p, { duration: motion.ringSweep.duration, easing: motion.ringSweep.easing }),
        );
  }, [p, reduce, sweep]);
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - sweep.value / 100),
  }));

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={
        percent == null
          ? t('a11y.adherenceNone')
          : t('a11y.adherencePercent', { n: toBn(Math.round(p)), label })
      }
    >
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={progress}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c}`}
          animatedProps={animatedProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.center}>
        <Text
          variant="monoSmall"
          style={{ color: fg, fontSize: size > 88 ? 16 : 14, lineHeight: size > 88 ? 21 : 19 }}
        >
          {center ?? (percent == null ? '—' : formatPercentBn(p))}
        </Text>
        {center ? null : (
          <Text
            variant="labelSmall"
            style={{ fontSize: 10, lineHeight: 13, color: onDark ? colors.onPrimary : undefined }}
            numberOfLines={1}
          >
            {label}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...ABS, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
