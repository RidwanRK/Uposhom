import { StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { Icon } from './Icon';
import { Text } from './Text';

/**
 * The sign that an account is on Premium: a warm gold pill with the crown, the same sand accent the
 * Premium screen draws on its emerald hero. Show it only from the server's gate (usePremium).
 */
export function PremiumBadge({ label }: { label?: string }) {
  const t = useT();
  return (
    <View style={styles.pill} accessibilityRole="text">
      <Icon name="crown" size={16} color={colors.onTintSun} />
      <Text variant="labelSmall" style={{ color: colors.onTintSun }}>
        {label ?? t('menu.premiumMember')}
      </Text>
    </View>
  );
}

/**
 * A small crown on the corner of an avatar (Instagram's verified tick, Telegram's Premium star), for
 * places with no room for the full badge. Wrap the avatar in a View with position relative.
 */
export function PremiumCrown({ size = 20 }: { size?: number }) {
  const t = useT();
  return (
    <View
      accessible
      accessibilityLabel={t('menu.premiumMember')}
      style={[
        styles.crown,
        { width: size, height: size, borderRadius: size / 2, top: -size / 4, right: -size / 4 },
      ]}
    >
      <Icon name="crown" size={size * 0.62} color={colors.onTintSun} />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.tintSun,
  },
  crown: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tintSun,
    borderWidth: 2,
    borderColor: colors.surfaceContainerLowest,
  },
});
