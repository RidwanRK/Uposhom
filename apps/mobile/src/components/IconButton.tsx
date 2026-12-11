import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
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
   * 'plain': just the icon (header and top bar). 'surface': white circle with a hairline edge.
   * 'glass': translucent circle on a dark evergreen panel. 'solid': white circle with an evergreen
   * icon on a dark panel.
   */
  tone?: 'plain' | 'surface' | 'glass' | 'solid';
  /** Unread count shown as a red dot with a number. */
  badge?: number;
  active?: boolean;
  /** Icon colour override, for a plain button on a coloured backdrop (the Home sky). */
  color?: string;
  /** What the button sits on, so the badge's ring matches it. */
  backdrop?: string;
}

/**
 * design.md button-icon: a 44dp circle with the spring press; the touch area around it is the full
 * 56dp. The unread count is badge-numeric.
 */
export function IconButton({
  icon,
  label,
  onPress,
  tone = 'surface',
  badge,
  active,
  color,
  backdrop,
}: Props) {
  const glass = tone === 'glass';
  const solid = tone === 'solid';
  const plain = tone === 'plain';
  const onHeader = glass || solid;
  const fg = color
    ? color
    : solid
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
          glass ? styles.glass : solid ? styles.solid : plain ? null : styles.surface,
          active && { backgroundColor: glass ? colors.surface : colors.tintMint },
        ]}
      >
        <Icon name={icon} size={plain ? 24 : 22} color={fg} />
      </View>
      {badge ? (
        <View
          style={[
            styles.badge,
            {
              borderColor:
                backdrop ?? (onHeader ? colors.primary : plain ? colors.background : colors.surface),
            },
          ]}
        >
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
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surface: {
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
  },
  glass: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  solid: { backgroundColor: colors.surfaceContainerLowest },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.emergency,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: colors.onEmergency, fontSize: 10, lineHeight: 13, fontWeight: '600' },
});
