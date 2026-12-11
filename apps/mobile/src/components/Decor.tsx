import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme/colors';

/**
 * Brand artwork only: every piece here is hidden from screen readers and ignores touches.
 *
 * The app keeps decoration to a minimum (design.md "Evergreen & Ivory"): no contour lines, waves or
 * scenery. What is left is the brand mark.
 */

/**
 * Kept for the dark evergreen panels that used to carry contour lines: it now draws nothing, so the
 * panels stay flat and quiet.
 */
export function ContourLines(_props: { opacity?: number }) {
  return null;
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
