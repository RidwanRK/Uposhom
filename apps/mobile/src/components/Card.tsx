import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { colors, tints } from '../theme/colors';
import { elevation, radius } from '../theme/spacing';

type Tone =
  'surface' | 'mint' | 'container' | 'amber' | 'danger' | 'sand' | 'sky' | 'peach' | 'lilac';

interface Props extends ViewProps {
  tone?: Tone;
  /** Border colour override (used for confidence highlighting). */
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}

const TONES: Record<Tone, string> = {
  surface: colors.surface,
  mint: colors.mintTint,
  container: colors.primaryContainer,
  amber: colors.amberSoft,
  danger: colors.dangerSoft,
  sand: colors.sandSoft,
  sky: tints.sky.bg,
  peach: tints.peach.bg,
  lilac: tints.lilac.bg,
};

/**
 * 24dp rounded card with roomy padding. White cards float on a soft shadow with a hairline edge; tinted cards sit flat
 * on the page like pastel tiles.
 */
export function Card({ tone = 'surface', borderColor, style, ...rest }: Props) {
  const white = tone === 'surface';
  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: TONES[tone],
          borderRadius: radius.lg,
          padding: 18,
          borderWidth: borderColor ? 2 : white ? 1 : 0,
          borderColor: borderColor ?? colors.outlineSoft,
        },
        white ? elevation.card : null,
        style,
      ]}
    />
  );
}
