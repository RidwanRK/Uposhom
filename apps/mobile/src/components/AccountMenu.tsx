import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { PROFILE_LIMITS } from '@uposhom/shared';
import { useCircle, usePremium } from '../hooks/queries';
import { useT } from '../i18n';
import { useSession } from '../store/session';
import { toBn } from '../utils/bangla';
import { colors, type TintName } from '../theme/colors';
import { motion } from '../theme/motion';
import { BORDER_WIDTH, MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { Button } from './Button';
import { ContourLines } from './Decor';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { Avatar, IconTile } from './Misc';
import { PressableScale } from './Motion';
import { PremiumBadge, PremiumCrown } from './PremiumBadge';
import { Text } from './Text';
import { Divider } from './ui/divider';

/** Shows a stored 8801XXXXXXXXX the way people write it: 01XXX-XXXXXX. */
function localPhone(msisdn: string): string {
  const local = msisdn.replace(/^88/, '');
  return local.length === 11 ? `${local.slice(0, 5)}-${local.slice(5)}` : local;
}

/**
 * The panel behind the ☰ button at the right of the family top bar, the pattern of Facebook's Menu
 * and Gmail's account panel: it slides in from the side the button is on, the account sits at the
 * top (with the Premium badge once the server says Premium), then the places to go. Back, the
 * backdrop and the close tile all shut it.
 */
export function AccountMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReducedMotion();
  const user = useSession((s) => s.user);
  const premium = usePremium();
  const { data } = useCircle();
  // The account holder's own profile: SELF, else the first one the circle lists (theirs).
  const self = data?.profiles.find((p) => p.relationship === 'SELF') ?? data?.profiles[0];

  const panelWidth = Math.min(width * 0.86, 380);
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = reduce
        ? 1
        : withTiming(1, {
            duration: motion.surfaceEnter.duration,
            easing: motion.surfaceEnter.easing,
          });
    } else if (reduce) {
      progress.value = 0;
      setMounted(false);
    } else {
      progress.value = withTiming(0, { duration: 220 }, (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      });
    }
  }, [visible, reduce, progress]);

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }));
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - progress.value) * panelWidth }],
  }));

  const go = (href: Href) => {
    onClose();
    router.push(href);
  };

  const name = user?.name || self?.name || '…';

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('a11y.close')}
        />
      </Animated.View>

      <Animated.View
        style={[styles.panel, { width: panelWidth }, panel]}
        accessibilityViewIsModal
        accessibilityLabel={t('menu.title')}
      >
        <View style={[styles.head, { paddingTop: insets.top + 12 }]}>
          <ContourLines />
          <View style={styles.headRow}>
            <Text
              variant="headlineMedium"
              style={{ flex: 1, color: colors.onPrimary }}
              accessibilityRole="header"
            >
              {t('menu.title')}
            </Text>
            <IconButton tone="glass" icon="close" label={t('a11y.close')} onPress={onClose} />
          </View>

          {/* The account: who is signed in, and their plan. */}
          <View style={styles.account}>
            <View style={styles.accountRow}>
              <View>
                <Avatar
                  emoji={self?.avatar}
                  size={60}
                  bg={colors.tintSky}
                  border={premium ? colors.onTintSun : colors.outlineVariant}
                />
                {premium ? <PremiumCrown size={24} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleLarge" numberOfLines={2}>
                  {name}
                </Text>
                {user?.email ? (
                  <Text variant="bodyMedium" numberOfLines={1}>
                    {user.email}
                  </Text>
                ) : null}
                {user?.msisdn ? (
                  <Text variant="monoSmall" numberOfLines={1}>
                    {localPhone(user.msisdn)}
                  </Text>
                ) : null}
              </View>
            </View>
            {premium ? (
              <PremiumBadge />
            ) : (
              <View style={{ gap: 8 }}>
                <View style={styles.freePill}>
                  <Text variant="labelSmall" style={{ color: colors.onSurfaceVariant }}>
                    {t('menu.freePlan')}
                  </Text>
                </View>
                <Text variant="caption">
                  {t('menu.upgradeHint', { members: toBn(PROFILE_LIMITS.premium) })}
                </Text>
                <Button
                  label={t('common.premiumTake')}
                  icon="crown-outline"
                  onPress={() => go('/premium')}
                />
              </View>
            )}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 20 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.group}>
            {self ? (
              <>
                <MenuRow
                  icon="account-circle-outline"
                  tint="sky"
                  label={t('menu.profile')}
                  sub={t('menu.profileSub')}
                  onPress={() => go(`/profile/${self.id}`)}
                />
                <Divider style={ROW_INDENT} />
              </>
            ) : null}
            <MenuRow
              icon="account-group-outline"
              tint="peach"
              label={t('menu.family')}
              sub={t('menu.familySub')}
              onPress={() => go('/family')}
            />
            <Divider style={ROW_INDENT} />
            <MenuRow
              icon="cog-outline"
              tint="mint"
              label={t('menu.settings')}
              sub={t('menu.settingsSub')}
              onPress={() => go('/settings')}
            />
          </View>

          <View style={styles.group}>
            <MenuRow
              icon={premium ? 'crown' : 'crown-outline'}
              tint="sun"
              label={t('menu.premium')}
              sub={premium ? t('menu.premiumSubOn') : t('menu.premiumSubOff')}
              onPress={() => go('/premium')}
            />
            <Divider style={ROW_INDENT} />
            <MenuRow
              icon="clipboard-text-outline"
              tint="peach"
              label={t('menu.orders')}
              onPress={() => go('/orders')}
            />
            <Divider style={ROW_INDENT} />
            <MenuRow
              icon="lifebuoy"
              tint="lilac"
              label={t('menu.help')}
              onPress={() => go('/legal/support')}
            />
          </View>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

function MenuRow({
  icon,
  tint,
  label,
  sub,
  onPress,
}: {
  icon: IconName;
  tint: TintName;
  label: string;
  sub?: string;
  onPress: () => void;
}) {
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} style={styles.row}>
      <IconTile icon={icon} tint={tint} size={44} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="titleMedium">{label}</Text>
        {sub ? (
          <Text variant="caption" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <Icon name="chevron-right" size={24} color="onSurfaceVariant" />
    </PressableScale>
  );
}

/** Row separators start after the 44dp icon tile and its gap, in line with the label. */
const ROW_INDENT = { marginLeft: 56 };

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderBottomLeftRadius: radius.xl,
    overflow: 'hidden',
    ...elevation.bar,
  },
  head: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
    overflow: 'hidden',
  },
  headRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4, minHeight: MIN_TOUCH },
  account: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
    ...elevation.card,
  },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  freePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainer,
  },
  list: { padding: 16, gap: 14 },
  group: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  row: { minHeight: MIN_TOUCH + 4, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
