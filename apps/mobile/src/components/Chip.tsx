import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, themed } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

/** Tappable filter / choice chip: solid lime when chosen, a soft grey pill otherwise. 56dp tall. */
export function Chip({ label, selected, onPress, icon, style }: ChipProps) {
  useTheme();
  const fg = selected ? colors.onPrimary : colors.onSurface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surfaceVariant,
          borderColor: selected ? colors.primary : colors.outlineSoft,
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

/** Tinted badges: every pairing is at least 4.5:1 in both themes. */
const TONES: Record<Tone, { bg: string; fg: string }> = themed(() => ({
  primary: { bg: colors.primaryContainer, fg: colors.onPrimaryContainer },
  amber: { bg: colors.amberSoft, fg: colors.tertiary },
  green: { bg: colors.takenSoft, fg: colors.taken },
  gray: { bg: colors.skipSoft, fg: colors.onSurfaceVariant },
  red: { bg: colors.dangerSoft, fg: colors.emergency },
  coral: { bg: colors.amberSoft, fg: colors.tertiary },
}));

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
  useTheme();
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
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    borderWidth: 1,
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
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
});
