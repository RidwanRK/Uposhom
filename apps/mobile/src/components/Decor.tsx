import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { colors } from '../theme/colors';

/**
 * Decorative artwork only: every piece here is hidden from screen readers and ignores touches.
 */

/**
 * The faint flowing lines over a dark green panel (design.md TopBar): on-primary strokes at 15%
 * opacity, filling the parent.
 */
export function ContourLines({ opacity = 0.15 }: { opacity?: number }) {
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox="0 0 390 140" preserveAspectRatio="xMidYMid slice">
        <G
          stroke={colors.onPrimary}
          strokeOpacity={Math.min(opacity, 0.2)}
          strokeWidth={1.5}
          fill="none"
        >
          <Path d="M-20 30C80 -10 180 70 300 20C350 0 390 25 420 15" />
          <Path d="M-20 65C90 25 210 95 330 45C370 30 400 50 420 40" />
          <Path d="M-20 100C100 60 220 130 340 80C380 64 404 84 420 76" />
        </G>
      </Svg>
    </View>
  );
}

/**
 * The organic lower edge of the green top bar (design.md "Animated Wave"): what lies below (`color`,
 * the page unless told otherwise) curves up into the green and drifts 12dp side to side over 6s.
 * Place it directly under the green panel.
 */
export function Wave({
  height = 24,
  color = colors.background,
}: {
  height?: number;
  color?: string;
}) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.value = withRepeat(
      withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [reduce, t]);
  const drift = useAnimatedStyle(() => ({ transform: [{ translateX: -12 * t.value }] }));
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={{ height, backgroundColor: colors.primary, overflow: 'hidden' }}
    >
      <Animated.View
        style={[{ position: 'absolute', left: 0, bottom: -1, width: '108%', height }, drift]}
      >
        <Svg width="100%" height={height} viewBox="0 0 420 24" preserveAspectRatio="none">
          <Path d="M0,12 C110,26 240,-2 420,14 L420,24 L0,24 Z" fill={color} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * The brand mark: an evergreen tile with a fine heart-and-pulse line drawn in ivory. `tone="light"`
 * gives the inverse (ivory tile, evergreen line) for use on a dark panel.
 */
export function LogoBadge({ size = 64, tone = 'dark' }: { size?: number; tone?: 'dark' | 'light' }) {
  const dark = tone === 'dark';
  const fg = dark ? colors.background : colors.primary;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: dark ? colors.primary : colors.background,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size * 0.56} height={size * 0.56} viewBox="0 0 48 48" fill="none">
        <Path
          d="M24 40C24 40 8.5 30.5 8.5 18.5C8.5 13.5 12.5 9.5 17.5 9.5C20.4 9.5 22.9 10.9 24 13C25.1 10.9 27.6 9.5 30.5 9.5C35.5 9.5 39.5 13.5 39.5 18.5C39.5 30.5 24 40 24 40Z"
          stroke={fg}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <Path
          d="M13.5 24H19L21.8 18.5L26.2 29L29 24H34.5"
          stroke={fg}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
