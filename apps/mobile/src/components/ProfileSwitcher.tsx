import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Profile } from '@uposhom/shared';
import { useActiveProfile, useCircle, usePremium } from '../hooks/queries';
import { bn, useT, type TFn } from '../i18n';
import { useSession } from '../store/session';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { Avatar } from './Misc';
import { PressableScale } from './Motion';
import { PremiumCrown } from './PremiumBadge';
import { Text } from './Text';
import { Divider } from './ui/divider';

type RelKey = keyof typeof bn.family.relationship;

/** "আমি", "মা", ...: whose routine this is, under the name. */
function relationLabel(t: TFn, p: Profile | undefined): string {
  if (!p) return '';
  const rel = (p.relationship in bn.family.relationship ? p.relationship : 'OTHER') as RelKey;
  return t(`family.relationship.${rel}`);
}

/**
 * The profile pill at the left of the family top bar: whose medicines are on screen. For the
 * account owner it opens a dropdown anchored under it (Google's account switcher, Netflix's
 * profile menu) to switch family member, add one, or see the whole family. Anyone else (a member's
 * own phone) sees a plain label: it is their routine and nobody else's.
 */
export function ProfileSwitcher() {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const { profile, profiles, setActive } = useActiveProfile();
  const { data } = useCircle();
  const premium = usePremium();
  const owner = useSession((s) => s.user?.role === 'FAMILY_ADMIN');

  const ref = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; h: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  const progress = useSharedValue(0);
  const open = anchor !== null;

  // Not the owner: always their own routine. Undo a switch left over from before.
  const first = profiles[0];
  useEffect(() => {
    if (!owner && first && profile && profile.id !== first.id) setActive(first.id);
  }, [owner, first, profile, setActive]);

  useEffect(() => {
    if (open) {
      setMounted(true);
      progress.value = reduce
        ? 1
        : withTiming(1, { duration: 180, easing: motion.surfaceEnter.easing });
    } else if (reduce) {
      progress.value = 0;
      setMounted(false);
    } else {
      progress.value = withTiming(0, { duration: 140 }, (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      });
    }
  }, [open, reduce, progress]);

  const fade = useAnimatedStyle(() => ({ opacity: progress.value }));
  const drop = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * -8 }, { scale: 0.96 + progress.value * 0.04 }],
  }));

  const openMenu = () =>
    ref.current?.measureInWindow((x: number, y: number, _w: number, h: number) =>
      setAnchor({ x, y, h }),
    );
  const close = () => setAnchor(null);
  const go = (href: Href) => {
    close();
    router.push(href);
  };

  const limit = data?.circle.maxProfiles ?? (data?.circle.tier === 'PREMIUM' ? 7 : 2);
  const atLimit = !!data && data.profiles.length >= limit;
  const menuWidth = Math.min(width - 32, 320);
  const left = anchor ? Math.max(16, Math.min(anchor.x, width - menuWidth - 16)) : 0;
  const top = anchor ? anchor.y + anchor.h + 8 : 0;
  // The name shrinks (with "…") when the bar is crowded: plain flex shrinking from the bar down to
  // this text, with a fixed cap. Never a percentage: inside the pressable's wrapper a % width
  // resolves against the content itself and squeezes the name away.

  const pill = (
    <>
      <View>
        <Avatar
          name={profile?.name}
          size={34}
          bg={colors.tintMint}
          border={colors.outlineVariant}
        />
        {/* Billing is the account's, so the crown shows on whichever profile is open. */}
        {premium && owner ? <PremiumCrown size={18} /> : null}
      </View>
      <View style={styles.name}>
        <Text variant="labelLarge" style={{ color: colors.onSurface }} numberOfLines={1}>
          {profile?.name ?? '…'}
        </Text>
        {profile ? (
          <Text variant="labelSmall" numberOfLines={1}>
            {relationLabel(t, profile)}
          </Text>
        ) : null}
      </View>
      {owner ? (
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color="onSurfaceVariant" />
      ) : null}
    </>
  );

  if (!owner) {
    return (
      <View style={styles.pill} accessible accessibilityLabel={profile?.name}>
        {pill}
      </View>
    );
  }

  return (
    <>
      <View ref={ref} collapsable={false} style={styles.shrink}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${profile?.name ?? ''}, ${t('topBar.switcher')}`}
          accessibilityState={{ expanded: open }}
          onPress={open ? close : openMenu}
          style={styles.pill}
        >
          {pill}
        </PressableScale>
      </View>

      <Modal
        visible={mounted}
        transparent
        animationType="none"
        onRequestClose={close}
        statusBarTranslucent
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, fade]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={t('a11y.close')}
          />
        </Animated.View>
        <Animated.View
          style={[styles.menu, { width: menuWidth, left, top, maxHeight: height - top - 24 }, drop]}
          accessibilityViewIsModal
        >
          <Text variant="labelLarge" style={styles.menuTitle} accessibilityRole="header">
            {t('topBar.switcherTitle')}
          </Text>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {profiles.map((p) => {
              const current = p.id === profile?.id;
              return (
                <MenuRow
                  key={p.id}
                  selected={current}
                  onPress={() => {
                    setActive(p.id);
                    close();
                  }}
                  style={[styles.option, current && styles.optionOn]}
                >
                  <Avatar
                    name={p.name}
                    size={40}
                    bg={colors.tintMint}
                    border={current ? colors.primary : colors.outlineVariant}
                  />
                  <View style={styles.optionText}>
                    <Text variant="titleMedium" numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text variant="caption" numberOfLines={1}>
                      {relationLabel(t, p)}
                    </Text>
                  </View>
                  {current ? <Icon name="check-circle" size={24} color="primary" /> : null}
                </MenuRow>
              );
            })}
          </ScrollView>
          <Divider style={{ marginVertical: 6 }} />
          {atLimit && data?.circle.tier !== 'PREMIUM' ? (
            <MenuLink
              icon="crown-outline"
              label={t('common.premiumTake')}
              onPress={() => go('/premium')}
            />
          ) : (
            <MenuLink
              icon="account-plus-outline"
              label={t('family.add')}
              onPress={() => go('/add-dependent')}
            />
          )}
          <MenuLink
            icon="account-group-outline"
            label={t('topBar.manageFamily')}
            onPress={() => go('/family')}
          />
        </Animated.View>
      </Modal>
    </>
  );
}

/**
 * A menu row. The pressed look is kept in state, not in a `style={({ pressed }) => ...}` function:
 * NativeWind's wrapper drops function styles on Pressable, which left every row unstyled (a column of
 * avatar, name and tick instead of one line).
 */
function MenuRow({
  selected,
  onPress,
  style,
  children,
}: {
  selected?: boolean;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[style, pressed && !selected && styles.optionPressed]}
    >
      {children}
    </Pressable>
  );
}

function MenuLink({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <MenuRow onPress={onPress} style={styles.link}>
      <View style={styles.linkIcon}>
        <Icon name={icon} size={22} color="primary" />
      </View>
      <Text variant="titleMedium" style={{ flex: 1, color: colors.primary }}>
        {label}
      </Text>
      <Icon name="chevron-right" size={20} color="onSurfaceVariant" />
    </MenuRow>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingLeft: 6,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  shrink: { flexShrink: 1 },
  name: { flexShrink: 1, maxWidth: 180 },
  backdrop: { backgroundColor: 'rgba(26,28,27,0.24)' },
  menu: {
    position: 'absolute',
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 8,
    ...elevation.bar,
  },
  menuTitle: {
    color: colors.onSurfaceVariant,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  optionText: { flex: 1, minWidth: 0, gap: 1 },
  optionOn: { backgroundColor: colors.tintMint },
  optionPressed: { backgroundColor: colors.surfaceContainer },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.md,
  },
  linkIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tintMint,
  },
});
