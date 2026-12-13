import { StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './Motion';
import { Text } from './Text';

/**
 * A small, quiet action inside a list row or beside a title, as wide as its label. Drawn 36dp tall;
 * the touch area around it keeps the 56dp every control has.
 */
export function PillButton({
  label,
  icon,
  onPress,
  tone = 'tonal',
  accessibilityLabel = label,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  /** tonal: the row's action. outline: a way back (Undo). */
  tone?: 'tonal' | 'outline';
  /** The whole action in words when the label alone does not say which row it is for. */
  accessibilityLabel?: string;
}) {
  const fg = tone === 'tonal' ? colors.onTintMint : colors.onSurfaceVariant;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={10}
      onPress={onPress}
      style={[styles.pill, tone === 'tonal' ? styles.tonal : styles.outline]}
    >
      {icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <Text variant="labelLarge" style={{ color: fg }} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: BORDER_WIDTH,
  },
  tonal: { backgroundColor: colors.tintMint, borderColor: colors.tintMint },
  outline: { backgroundColor: 'transparent', borderColor: colors.outlineVariant },
});
