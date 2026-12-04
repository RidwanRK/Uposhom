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
 * design.md card-elevated: a 28dp squircle with a 1.5dp outline-variant edge. White cards rest on
 * the emerald ambient shadow; tinted cards sit flat on the page like pastel tiles.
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
          padding: 16,
          borderWidth: borderColor ? 2 : BORDER_WIDTH,
          borderColor: borderColor ?? (white ? colors.outlineVariant : 'rgba(189,201,196,0.6)'),
        },
        white ? elevation.card : null,
        style,
      ]}
    />
  );
}
