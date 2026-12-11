import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { useAlerts, useMemberPhone, useNow } from '../hooks/queries';
import { useSettings } from '../store/settings';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { AccountMenu } from './AccountMenu';
import { IconButton } from './IconButton';
import { MemberSheet } from './MemberSheet';
import { PressableScale } from './Motion';
import { ProfileSwitcher } from './ProfileSwitcher';
import { deviceHour, skyAt } from './SkyScene';
import { Text } from './Text';

/**
 * The shared TopBar of the family tabs: a quiet bar on the ivory page, with no panel or ornament.
 * On the left the profile pill: whose routine this is, with a crown for a Premium account, and for
 * the owner a dropdown to switch family member. On the right the language switch, the bell and the
 * ☰ button that opens the account panel (profile, settings, Premium).
 *
 * On Home (`sky`) the bar takes the colour of the sky at this hour, so the day panel below runs on
 * from it without a seam, and its icons turn light after dark.
 */
export function TopBar({ sky: onSky = false }: { sky?: boolean }) {
  const t = useT();
  const now = useNow();
  const sky = onSky ? skyAt(deviceHour(now)) : null;
  const dark = !!sky?.darkTop;
  const bg = sky ? sky.top : colors.background;
  const ink = dark ? '#FFFFFF' : colors.onSurface;
  const { data } = useAlerts();
  const { member, memberProfile } = useMemberPhone();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const unread = (data?.alerts ?? []).filter((a) => !a.acknowledged).length;

  return (
    <View style={[styles.wrap, { backgroundColor: bg }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View>
        <SafeAreaView edges={['top']}>
          <View style={styles.row}>
            <ProfileSwitcher />
            <View style={{ flex: 1 }} />
            <LanguageToggle dark={dark} />
            {member ? (
              // A member's own phone: no family alerts, scanning or AI, just this phone's menu.
              <IconButton
                tone="plain"
                color={ink}
                backdrop={bg}
                icon="cog-outline"
                label={t('member.menu')}
                onPress={() => setMenuOpen(true)}
              />
            ) : (
              <>
                <IconButton
                  tone="plain"
                  color={ink}
                  backdrop={bg}
                  icon="bell-outline"
                  label={t('topBar.bell')}
                  badge={unread}
                  onPress={() => router.push('/alerts')}
                />
                <IconButton
                  tone="plain"
                  color={ink}
                  backdrop={bg}
                  icon="menu"
                  label={t('topBar.menu')}
                  onPress={() => setAccountOpen(true)}
                />
              </>
            )}
          </View>
        </SafeAreaView>
      </View>
      {member ? (
        <MemberSheet
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          name={memberProfile?.name ?? ''}
        />
      ) : (
        <AccountMenu visible={accountOpen} onClose={() => setAccountOpen(false)} />
      )}
    </View>
  );
}

/** The switch's track and knob (dp). The touch area is the full 56dp tall. */
const LANG_TRACK_WIDTH = 76;
const TRACK_HEIGHT = 34;
const KNOB_INSET = 3;
const KNOB_WIDTH = LANG_TRACK_WIDTH / 2 - KNOB_INSET;

/**
 * The language switch on every family tab: a frosted track reading বাং | EN (each in its own
 * script, so it can be found from either language) with a white knob that slides to the language in
 * use. One tap flips it. Same effect as the choice in Settings.
 */
function LanguageToggle({ dark }: { dark: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  const english = language === 'en';
  const x = useSharedValue(english ? 1 : 0);

  useEffect(() => {
    const to = english ? 1 : 0;
    x.value = reduce
      ? to
      : withTiming(to, { duration: motion.slide.duration, easing: motion.slide.easing });
  }, [english, reduce, x]);

  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value * (LANG_TRACK_WIDTH / 2 - KNOB_INSET) }],
  }));

  return (
    <PressableScale
      accessibilityRole="switch"
      accessibilityState={{ checked: english }}
      accessibilityLabel={t('topBar.english')}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        setLanguage(english ? 'bn' : 'en');
        // Refetch so reminders are rebuilt in the new language and screens pick up new text.
        void qc.invalidateQueries();
      }}
      style={styles.langTouch}
      hitSlop={4}
    >
      <View style={[styles.track, dark && styles.trackDark]}>
        <Animated.View style={[styles.knob, knob]} />
        <Text
          variant="labelLarge"
          style={[styles.langText, dark && styles.langTextDark, !english && styles.langTextOn]}
        >
          বাং
        </Text>
        <Text
          variant="labelLarge"
          style={[styles.langText, dark && styles.langTextDark, english && styles.langTextOn]}
        >
          EN
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  langTouch: {
    width: LANG_TRACK_WIDTH + 4,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: LANG_TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainer,
  },
  knob: {
    position: 'absolute',
    left: KNOB_INSET - 1,
    top: KNOB_INSET - 1,
    width: KNOB_WIDTH,
    height: TRACK_HEIGHT - KNOB_INSET * 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainerLowest,
    shadowColor: '#1A1C1B',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  langText: {
    flex: 1,
    textAlign: 'center',
    color: colors.onSurfaceVariant,
    fontWeight: '600',
    fontSize: 12,
    lineHeight: 17,
  },
  langTextOn: { color: colors.onSurface },
  langTextDark: { color: 'rgba(255,255,255,0.75)' },
  trackDark: { backgroundColor: 'rgba(255,255,255,0.14)' },
  wrap: { backgroundColor: colors.background },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 20,
    paddingRight: 12,
    paddingTop: 8,
    paddingBottom: 0,
    minHeight: MIN_TOUCH + 8,
  },
});
