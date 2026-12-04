import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme/colors';
import { ABS } from '../theme/spacing';

/**
 * Decorative artwork only: every piece here is hidden from screen readers and ignores touches.
 */

/** Flowing contour lines in warm sand, laid over a green panel (fills its parent). */
export function ContourLines({ opacity = 0.32 }: { opacity?: number }) {
  const top = Array.from({ length: 7 }, (_, i) => i * 20);
  const bottom = Array.from({ length: 6 }, (_, i) => i * 18);
  return (
    <View style={styles.fill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
        <G stroke={colors.sand} strokeOpacity={opacity} strokeWidth={1.4} fill="none">
          {top.map((o) => (
            <Path key={`t${o}`} d={`M-20 ${o - 10} C 90 ${o + 40}, 190 ${o - 60}, 420 ${o + 50}`} />
          ))}
          {bottom.map((o) => (
            <Path
              key={`b${o}`}
              d={`M150 ${320 - o} C 240 ${250 - o}, 300 ${330 - o}, 420 ${230 - o}`}
            />
          ))}
        </G>
      </Svg>
    </View>
  );
}

/** The curved lower edge of a green header: shallow on the left, deeper on the right. */
export function Wave({ color = colors.primary, height = 28 }: { color?: string; height?: number }) {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height={height} viewBox="0 0 400 28" preserveAspectRatio="none">
        <Path d="M0 0H400V28C300 4 170 -2 0 14Z" fill={color} />
      </Svg>
    </View>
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
        <Path d="M40 168C34 132 58 110 92 112C92 146 72 168 40 168Z" fill="#7CC6A6" />
        <Path d="M44 164C58 146 70 134 86 120" stroke="#3E9A76" strokeWidth={3} fill="none" />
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
          <Path d="M0 -12H16A12 12 0 0 1 16 12H0Z" fill="#E9A65A" />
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
