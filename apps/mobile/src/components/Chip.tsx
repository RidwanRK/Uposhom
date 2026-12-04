import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Pressable } from './ui/pressable';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

/** Tappable filter / choice chip: solid green when chosen. 56dp tall like every other touch target. */
export function Chip({ label, selected, onPress, icon, style }: ChipProps) {
  const fg = selected ? colors.onPrimary : colors.onSurface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.outline,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text variant="bodyLarge" style={{ color: fg, fontWeight: selected ? '700' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

type Tone = 'primary' | 'amber' | 'green' | 'gray' | 'red' | 'coral';

/** Soft tinted badges with dark text: each pairing is at least 5.4:1. */
const TONES: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: colors.primaryContainer, fg: colors.onPrimaryContainer },
  amber: { bg: '#FFE9DA', fg: '#9A3412' },
  green: { bg: '#DDF3E6', fg: '#11643C' },
  gray: { bg: '#ECEFF1', fg: '#455A64' },
  red: { bg: '#FDE4E4', fg: '#B71C1C' },
  coral: { bg: '#FFE9DA', fg: '#9A3412' },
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
      <Text variant="caption" style={{ color: t.fg, fontWeight: '700' }}>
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
    borderWidth: 1.5,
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
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
});
