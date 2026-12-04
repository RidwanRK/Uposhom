import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme/colors';
import { ABS } from '../theme/spacing';

/**
 * Decorative artwork only: every piece here is hidden from screen readers and ignores touches.
 */

/**
 * The faint flowing lines over an emerald header (design.md TopBar): on-primary strokes at 15%
 * opacity, filling the parent.
 */
export function ContourLines({ opacity = 0.15 }: { opacity?: number }) {
  return (
    <View style={styles.fill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 390 140" preserveAspectRatio="xMidYMid slice">
        <G stroke={colors.onPrimary} strokeOpacity={Math.min(opacity, 0.2)} strokeWidth={1.5} fill="none">
          <Path d="M-20 30C80 -10 180 70 300 20C350 0 390 25 420 15" />
          <Path d="M-20 65C90 25 210 95 330 45C370 30 400 50 420 40" />
          <Path d="M-20 100C100 60 220 130 340 80C380 64 404 84 420 76" />
        </G>
      </Svg>
    </View>
  );
}

/**
 * The organic lower edge of an emerald header (design.md "Animated Wave"): the page colour curves up
 * into the green and drifts 12dp side to side over 6s. Place it directly under the green panel.
 */
export function Wave({ height = 24 }: { height?: number }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduce, t]);
  const drift = useAnimatedStyle(() => ({ transform: [{ translateX: -12 * t.value }] }));
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={{ height, backgroundColor: colors.primary, overflow: 'hidden' }}
    >
      <Animated.View style={[{ position: 'absolute', left: 0, bottom: -1, width: '108%', height }, drift]}>
        <Svg width="100%" height={height} viewBox="0 0 420 24" preserveAspectRatio="none">
          <Path d="M0,12 C110,26 240,-2 420,14 L420,24 L0,24 Z" fill={colors.background} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * The brand tile on an emerald hero (redesign welcome / sign-in): a frosted 28dp squircle holding an
 * outlined heart with a pulse line, floating gently up and down.
 */
export function LogoBadge({ size = 80 }: { size?: number }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduce, t]);
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: -4 * t.value }] }));
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: size,
          height: size,
          borderRadius: 28,
          backgroundColor: 'rgba(255,255,255,0.15)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.3)',
          alignItems: 'center',
          justifyContent: 'center',
        },
        float,
      ]}
    >
      <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 48 48" fill="none">
        <Path
          d="M24 41C24 41 8 31 8 18.5C8 13.25 12.25 9 17.5 9C20.5 9 23.15 10.4 24 12.6C24.85 10.4 27.5 9 30.5 9C35.75 9 40 13.25 40 18.5C40 31 24 41 24 41Z"
          fill={colors.onPrimary}
          fillOpacity={0.22}
          stroke={colors.onPrimary}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        <Path
          d="M13 24H18.5L21.5 18L26.5 29L29.5 24H35"
          stroke={colors.onPrimary}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

/** App mark: a green heart with a white pulse line, on a white rounded tile. */
export function LogoMark({ size = 72 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size * 0.72} height={size * 0.72} viewBox="0 0 64 64">
        <Path
          d="M32 55C14 43 5 31 9 20C12 11 24 8 32 18C40 8 52 11 55 20C59 31 50 43 32 55Z"
          fill={colors.primary}
        />
        <Path
          d="M12 33H22L26 25L32 41L37 29L40 33H52"
          stroke={colors.surface}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </View>
  );
}

/**
 * Welcome illustration: a heart with a pulse inside a warm sun, a capsule, a leaf and small plus
 * signs. Drawn for dark green backgrounds.
 */
export function HeroArt({ width = 240, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  const height = (width * 200) / 240;
  return (
    <View style={style} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} viewBox="0 0 240 200">
        <Circle cx={120} cy={104} r={92} fill={colors.sand} fillOpacity={0.14} />
        <Circle cx={120} cy={104} r={70} fill={colors.sand} />
        {/* Leaf, behind the sun on the lower left. */}
        <Path d="M40 168C34 132 58 110 92 112C92 146 72 168 40 168Z" fill={colors.tintMint} />
        <Path d="M44 164C58 146 70 134 86 120" stroke={colors.primaryContainer} strokeWidth={3} fill="none" />
        {/* Heart with a pulse line. */}
        <Path
          d="M120 146C90 126 78 106 84 88C89 74 108 70 120 86C132 70 151 74 156 88C162 106 150 126 120 146Z"
          fill={colors.surface}
        />
        <Path
          d="M88 106H104L110 94L118 120L126 98L131 106H152"
          stroke={colors.primary}
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        {/* Capsule, upper right. */}
        <G transform="translate(186 50) rotate(38)">
          <Rect x={-28} y={-12} width={56} height={24} rx={12} fill={colors.surface} />
          <Path d="M0 -12H16A12 12 0 0 1 16 12H0Z" fill={colors.secondaryContainer} />
          <Rect x={-20} y={-6} width={12} height={4} rx={2} fill={colors.surface} opacity={0.7} />
        </G>
        {/* Plus signs and dots. */}
        <Path
          d="M46 44V60M38 52H54"
          stroke={colors.surface}
          strokeWidth={4}
          strokeLinecap="round"
        />
        <Path
          d="M200 140V152M194 146H206"
          stroke={colors.sand}
          strokeWidth={4}
          strokeLinecap="round"
        />
        <Circle cx={70} cy={28} r={4} fill={colors.sand} />
        <Circle cx={214} cy={104} r={5} fill={colors.surface} fillOpacity={0.7} />
        <Circle cx={160} cy={186} r={4} fill={colors.surface} fillOpacity={0.6} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...ABS },
});
