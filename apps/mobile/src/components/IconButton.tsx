import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { MIN_TOUCH, elevation } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Pressable } from './ui/pressable';

interface Props {
  icon: IconName;
  /** Read by screen readers (the button has no visible text). */
  label: string;
  onPress: () => void;
  /** 'surface': white tile on a light screen. 'glass': frosted tile on a green header. */
  tone?: 'surface' | 'glass';
  /** Unread count shown as a red dot with a number. */
  badge?: number;
  active?: boolean;
}

/**
 * Rounded-square icon button. The tile you see is 48dp; the touch area around it is the full 56dp
 * (design.md section 4).
 */
export function IconButton({ icon, label, onPress, tone = 'surface', badge, active }: Props) {
  const glass = tone === 'glass';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.touch}
      hitSlop={4}
    >
      <View
        style={[
          styles.tile,
          glass ? styles.glass : styles.surface,
          active && { backgroundColor: glass ? colors.surface : colors.primaryContainer },
        ]}
      >
        <Icon
          name={icon}
          size={24}
          color={glass ? (active ? colors.primary : colors.onPrimary) : colors.onSurface}
        />
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text variant="caption" style={styles.badgeText}>
            {toBn(badge > 9 ? '9+' : badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  surface: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineSoft,
    ...elevation.card,
  },
  glass: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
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
  badgeText: { color: colors.onError, fontSize: 10, lineHeight: 13, fontWeight: '700' },
});
