import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './Motion';
import { Text } from './Text';

interface Props {
  icon: IconName;
  /** Read by screen readers (the button has no visible text). */
  label: string;
  onPress: () => void;
  /**
   * 'surface': white tile on a light screen. 'glass': frosted tile on the emerald header. 'solid':
   * white tile with an emerald icon on the header, for its main action (scan).
   */
  tone?: 'surface' | 'glass' | 'solid';
  /** Unread count shown as a red dot with a number. */
  badge?: number;
  active?: boolean;
}

/**
 * design.md button-icon: a 48dp rounded-square (16dp) tile with the spring press; the touch area
 * around it is the full 56dp. The unread count is badge-numeric.
 */
export function IconButton({ icon, label, onPress, tone = 'surface', badge, active }: Props) {
  const glass = tone === 'glass';
  const solid = tone === 'solid';
  const onHeader = glass || solid;
  const fg = solid
    ? colors.primary
    : glass
      ? active
        ? colors.primary
        : colors.onPrimary
      : active
        ? colors.onTintMint
        : colors.onSurface;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.touch}
      hitSlop={4}
    >
      <View
        style={[
          styles.tile,
          glass ? styles.glass : solid ? styles.solid : styles.surface,
          active && { backgroundColor: glass ? colors.surface : colors.tintMint },
        ]}
      >
        <Icon name={icon} size={24} color={fg} />
      </View>
      {badge ? (
        <View style={[styles.badge, onHeader && { borderColor: colors.primary }]}>
          <Text variant="caption" style={styles.badgeText}>
            {toBn(badge > 9 ? '9+' : badge)}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  touch: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  tile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surface: {
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    ...elevation.card,
  },
  glass: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  solid: { backgroundColor: colors.surfaceContainerLowest, ...elevation.card },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.emergency,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: colors.onEmergency, fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
