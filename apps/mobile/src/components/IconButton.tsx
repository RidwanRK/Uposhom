import { Pressable, View } from 'react-native';
import { colors, themedStyles } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { toBn } from '../utils/bangla';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface Props {
  icon: IconName;
  /** Read by screen readers (the button has no visible text). */
  label: string;
  onPress: () => void;
  /** 'surface': a card-coloured circle. 'glass': a frosted circle over the screen's glow. */
  tone?: 'surface' | 'glass';
  /** Unread count shown as a lime dot with a number. */
  badge?: number;
  active?: boolean;
}

/**
 * Round icon button. The circle you see is 46dp; the touch area around it is the full 56dp
 * (design.md section 4).
 */
export function IconButton({ icon, label, onPress, tone = 'surface', badge, active }: Props) {
  useTheme();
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
          active && { backgroundColor: colors.primary, borderColor: colors.primary },
        ]}
      >
        <Icon name={icon} size={22} color={active ? colors.onPrimary : colors.onSurface} />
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

const styles = themedStyles(() => ({
  touch: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  surface: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineSoft,
  },
  glass: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: colors.onPrimary, fontSize: 10, lineHeight: 13, fontWeight: '700' },
}));
