import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { colors, tints } from '../theme/colors';
import { BORDER_WIDTH, elevation, radius } from '../theme/spacing';

type Tone =
  | 'surface'
  | 'low'
  | 'mint'
  | 'container'
  | 'amber'
  | 'danger'
  | 'taken'
  | 'sand'
  | 'sun'
  | 'sky'
  | 'peach'
  | 'lilac'
  | 'rose';

interface Props extends ViewProps {
  tone?: Tone;
  /** Border colour override (used for confidence and status highlighting). */
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}

const TONES: Record<Tone, string> = {
  surface: colors.surfaceContainerLowest,
  low: colors.surfaceContainerLow,
  mint: tints.mint.bg,
  container: tints.mint.bg,
  amber: colors.snoozeSoft,
  danger: colors.emergencySoft,
  taken: colors.takenSoft,
  sand: tints.sun.bg,
  sun: tints.sun.bg,
  sky: tints.sky.bg,
  peach: tints.peach.bg,
  lilac: tints.lilac.bg,
  rose: tints.rose.bg,
};

/**
 * design.md card-elevated: a 20dp card. White cards carry a hairline outline-variant edge and a
 * barely-there shadow; tinted cards sit flat on the page with no edge at all.
 */
export function Card({ tone = 'surface', borderColor, style, ...rest }: Props) {
  const white = tone === 'surface';
  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: TONES[tone],
          borderRadius: radius.xl,
          padding: 18,
          borderWidth: borderColor ? 1.5 : white ? BORDER_WIDTH : 0,
          borderColor: borderColor ?? colors.outlineVariant,
        },
        white ? elevation.card : null,
        style,
      ]}
    />
  );
}
