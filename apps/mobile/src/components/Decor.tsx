import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, getThemeMode } from '../theme/colors';
import { useTheme } from '../theme/useTheme';

/**
 * Decorative artwork only: every piece here is hidden from screen readers and ignores touches.
 */

/**
 * A soft pool of olive light behind the top edge of a screen, the way the dark references glow.
 * In the light theme the same shape is a pale lime wash. Fills its parent; put it first.
 */
export function Glow({ height = 380, strength = 1 }: { height?: number; strength?: number }) {
  useTheme();
  const dark = getThemeMode() === 'dark';
  const peak = (dark ? 0.8 : 0.6) * strength;
  return (
    <View
      style={[styles.glow, { height }]}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="glow" cx="72%" cy="14%" rx="78%" ry="82%" fx="72%" fy="14%">
            <Stop offset="0" stopColor={colors.glow} stopOpacity={peak} />
            <Stop offset="0.55" stopColor={colors.glow} stopOpacity={peak * 0.28} />
            <Stop offset="1" stopColor={colors.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />
      </Svg>
    </View>
  );
}

/** App mark: a lime tile with an ink heart and a pulse line. */
export function LogoMark({ size = 72 }: { size?: number }) {
  useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.34,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 64 64">
        <Path
          d="M32 55C14 43 5 31 9 20C12 11 24 8 32 18C40 8 52 11 55 20C59 31 50 43 32 55Z"
          fill={colors.onPrimary}
        />
        <Path
          d="M12 33H22L26 25L32 41L37 29L40 33H52"
          stroke={colors.primary}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', top: 0, left: 0, right: 0 },
});
