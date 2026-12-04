import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './Motion';
import { Text } from './Text';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

/**
 * Tappable filter / choice chip: a white capsule with a soft edge, solid emerald when chosen. 56dp
 * tall like every other touch target, with the spring press.
 */
export function Chip({ label, selected, onPress, icon, style }: ChipProps) {
  const fg = selected ? colors.onPrimary : colors.onSurface;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surfaceContainerLowest,
          borderColor: selected ? colors.primary : colors.outlineVariant,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text variant="labelLarge" style={{ color: fg }}>
        {label}
      </Text>
    </PressableScale>
  );
}

type Tone = 'primary' | 'amber' | 'green' | 'gray' | 'red' | 'coral';

/** Soft status pills (design.md *-soft / on-*-soft pairs). */
const TONES: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: colors.tintMint, fg: colors.onTintMint },
  amber: { bg: colors.snoozeSoft, fg: colors.onSnoozeSoft },
  green: { bg: colors.takenSoft, fg: colors.onTakenSoft },
  gray: { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant },
  red: { bg: colors.emergencySoft, fg: colors.onEmergencySoft },
  coral: { bg: colors.tintPeach, fg: colors.onTintPeach },
};

/** Non-interactive status badge (no 56dp requirement: it is a label, not a control). */
export function Badge({
  label,
  tone = 'primary',
  icon,
}: {
  label: string;
  tone?: Tone;
  icon?: IconName;
}) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Icon name={icon} size={16} color={t.fg} /> : null}
      <Text variant="labelSmall" style={{ color: t.fg }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    borderWidth: BORDER_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
});
