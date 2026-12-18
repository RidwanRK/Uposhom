import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { PROFILE_LIMITS } from '@uposhom/shared';
import { stepsOf, type TourTargetId } from '../data/guides';
import { useCircle, usePremium } from '../hooks/queries';
import { replayGuide } from '../hooks/useGuide';
import { useT } from '../i18n';
import { useSession } from '../store/session';
import { useTour } from '../store/tour';
import { toBn } from '../utils/bangla';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { Avatar } from './Misc';
import { PressableScale } from './Motion';
import { PremiumBadge, PremiumCrown } from './PremiumBadge';
import { Text } from './Text';
import { TourOverlay } from './TourOverlay';
import { TourScrollView, TourTarget } from './TourTarget';
import { Divider } from './ui/divider';

/** Shows a stored 8801XXXXXXXXX the way people write it: 01XXX-XXXXXX. */
function localPhone(msisdn: string): string {
  const local = msisdn.replace(/^88/, '');
  return local.length === 11 ? `${local.slice(0, 5)}-${local.slice(5)}` : local;
}

/**
 * The panel behind the ☰ button at the right of the family top bar, a navigation drawer as in Gmail
 * or Google Drive: it slides in from the side the button is on, narrow enough that the app stays in
 * view, with the account in a compact header (Premium badge, or a small upgrade chip) and then one
 * line per place to go. Back, the backdrop and the close button all shut it.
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

  // A drawer, not a second screen: at most 300dp, and always at least 72dp of the app left showing.
  const panelWidth = Math.min(width - 72, 300);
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

  // The button guide walks through this panel too: it opens it, and shuts it when it moves on.
  const guided = useTour((s) => !!s.active && !!stepsOf(s.active.guide)[s.active.index]?.inMenu);
  const wasGuided = useRef(false);
  useEffect(() => {
    if (wasGuided.current && !guided && visible) onClose();
    wasGuided.current = guided;
  }, [guided, visible, onClose]);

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
      // Back during the guide closes the guide, and the panel with it.
      onRequestClose={guided ? useTour.getState().finish : onClose}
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
        {/* The account, compact: who is signed in and their plan, as in Gmail's or Drive's drawer. */}
        <View style={[styles.head, { paddingTop: insets.top + 8 }]}>
          <View style={styles.headTop}>
            <Text variant="titleMedium" style={styles.title} accessibilityRole="header">
              {t('menu.title')}
            </Text>
            <IconButton icon="close" label={t('a11y.close')} onPress={onClose} />
          </View>
          <View style={styles.accountRow}>
            <View>
              <Avatar
                name={user?.name || self?.name}
                size={48}
                bg={colors.tintMint}
                border={premium ? colors.onTintSun : colors.outlineVariant}
              />
              {premium ? <PremiumCrown size={20} /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <Text variant="titleMedium" numberOfLines={1}>
                {name}
              </Text>
              {user?.email ? (
                <Text variant="caption" numberOfLines={1}>
                  {user.email}
                </Text>
              ) : null}
              {user?.msisdn ? (
                <Text variant="caption" numberOfLines={1}>
                  {localPhone(user.msisdn)}
                </Text>
              ) : null}
            </View>
          </View>
          {premium ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <PremiumBadge />
            </View>
          ) : (
            <PressableScale
              accessibilityRole="button"
              accessibilityHint={t('menu.upgradeHint', { members: toBn(PROFILE_LIMITS.premium) })}
              onPress={() => go('/premium')}
              style={styles.upgrade}
            >
              <Text variant="labelSmall" style={{ color: colors.onSurfaceVariant }}>
                {t('menu.freePlan')}
              </Text>
              <View style={styles.dot} />
              <Icon name="crown-outline" size={16} color={colors.onTintSun} />
              <Text variant="labelLarge" style={{ color: colors.onTintSun }}>
                {t('common.premiumTake')}
              </Text>
            </PressableScale>
          )}
        </View>

        <Divider />

        <TourScrollView
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 16 }]}
          showsVerticalScrollIndicator={false}
        >
          {self ? (
            <MenuRow
              tour="menu.profile"
              icon="account-circle-outline"
              label={t('menu.profile')}
              onPress={() => go(`/profile/${self.id}`)}
            />
          ) : null}
          <MenuRow
            tour="menu.family"
            icon="account-group-outline"
            label={t('menu.family')}
            onPress={() => go('/family')}
          />
          <MenuRow
            tour="menu.orders"
            icon="clipboard-text-outline"
            label={t('menu.orders')}
            onPress={() => go('/orders')}
          />

          <Divider style={styles.sectionGap} />

          <MenuRow
            tour="menu.premium"
            icon={premium ? 'crown' : 'crown-outline'}
            label={t('menu.premium')}
            iconColor={colors.onTintSun}
            onPress={() => go('/premium')}
          />
          <MenuRow
            tour="menu.settings"
            icon="cog-outline"
            label={t('menu.settings')}
            onPress={() => go('/settings')}
          />
          <MenuRow
            tour="menu.guide"
            icon="gesture-tap-button"
            label={t('guide.replay')}
            onPress={() => {
              onClose();
              replayGuide();
            }}
          />
          <MenuRow
            tour="menu.help"
            icon="lifebuoy"
            label={t('menu.help')}
            onPress={() => go('/legal/support')}
          />
        </TourScrollView>
      </Animated.View>
      <TourOverlay inMenu />
    </Modal>
  );
}

/** One line per place, like an Android navigation drawer: icon, label, nothing else to read. */
function MenuRow({
  tour,
  icon,
  label,
  iconColor = colors.onSurfaceVariant,
  onPress,
}: {
  /** Its name in the button guide. */
  tour: TourTargetId;
  icon: IconName;
  label: string;
  iconColor?: string;
  onPress: () => void;
}) {
  return (
    <TourTarget id={tour}>
      <PressableScale accessibilityRole="button" onPress={onPress} style={styles.row}>
        <Icon name={icon} size={24} color={iconColor} />
        <Text variant="titleMedium" style={{ flex: 1 }} numberOfLines={1}>
          {label}
        </Text>
      </PressableScale>
    </TourTarget>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.surfaceContainerLowest,
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
    overflow: 'hidden',
    ...elevation.bar,
  },
  head: { paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  headTop: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  title: { flex: 1, color: colors.onSurfaceVariant },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  upgrade: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.tintSun,
  },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.onSurfaceVariant },
  list: { paddingVertical: 8, paddingHorizontal: 8 },
  sectionGap: { marginVertical: 8, marginHorizontal: 8 },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
  },
});
