import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { colors, tints, themed } from '../theme/colors';
import { elevation, radius } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';

type Tone =
  | 'surface'
  | 'mint'
  | 'container'
  | 'amber'
  | 'danger'
  | 'sand'
  | 'sky'
  | 'peach'
  | 'lilac'
  | 'lime';

interface Props extends ViewProps {
  tone?: Tone;
  /** Border colour override (used for confidence highlighting). */
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}

const TONES: Record<Tone, string> = themed(() => ({
  surface: colors.surface,
  mint: colors.mintTint,
  container: colors.primaryContainer,
  amber: colors.amberSoft,
  danger: colors.dangerSoft,
  sand: colors.sandSoft,
  sky: tints.sky.bg,
  peach: tints.peach.bg,
  lilac: tints.lilac.bg,
  // The feature card: solid lime with ink text. Children set their own `onPrimary` colour.
  lime: colors.primary,
}));

/**
 * 32dp rounded card. The surface card has a hairline edge (and a soft shadow in the light theme);
 * tinted cards sit flat on the page.
 */
export function Card({ tone = 'surface', borderColor, style, ...rest }: Props) {
  useTheme();
  const plain = tone === 'surface';
  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: TONES[tone],
          borderRadius: radius.xl,
          padding: 18,
          borderWidth: borderColor ? 2 : plain ? 1 : 0,
          borderColor: borderColor ?? colors.outlineSoft,
        },
        plain ? elevation.card : null,
        style,
      ]}
    />
  );
}
