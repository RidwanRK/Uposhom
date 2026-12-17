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
import { ContourLines, Wave } from './Decor';
import { IconButton } from './IconButton';
import { MemberSheet } from './MemberSheet';
import { PressableScale } from './Motion';
import { ProfileSwitcher } from './ProfileSwitcher';
import { deviceHour, skyAt } from './SkyScene';
import { Text } from './Text';
import { TourTarget } from './TourTarget';

/**
 * The shared TopBar of the family tabs (design.md): an emerald panel with
 * faint contour lines and the drifting wave edge. On the left the white profile pill: whose routine
 * this is, with a crown for a Premium account, and for the owner a dropdown to switch family member.
 * On the right the language switch, the frosted bell and the ☰ tile that opens the account panel
 * (profile, settings, Premium). Scanning and asking about medicines live on Home and Vault.
 *
 * On Home (`sky`) the wave is cut from the sky at this hour, so the full-width day box below runs on
 * from the green panel without a strip of page between them.
 */
export function TopBar({ sky = false }: { sky?: boolean }) {
  const t = useT();
  const now = useNow();
  const below = sky ? skyAt(deviceHour(now)).top : colors.background;
  const { data } = useAlerts();
  const { member, memberProfile } = useMemberPhone();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const unread = (data?.alerts ?? []).filter((a) => !a.acknowledged).length;

  return (
    <View style={styles.wrap}>
      <StatusBar style="light" />
      <View style={styles.green}>
        <ContourLines />
        <SafeAreaView edges={['top']}>
          <View style={styles.row}>
            <TourTarget id="top.profile" style={styles.profile}>
              <ProfileSwitcher />
            </TourTarget>
            <View style={{ flex: 1 }} />
            <TourTarget id="top.language">
              <LanguageToggle />
            </TourTarget>
            {member ? (
              // A member's own phone: no family alerts, scanning or AI, just this phone's menu.
              <TourTarget id="top.memberMenu">
                <IconButton
                  tone="glass"
                  icon="cog-outline"
                  label={t('member.menu')}
                  onPress={() => setMenuOpen(true)}
                />
              </TourTarget>
            ) : (
              <>
                <TourTarget id="top.bell">
                  <IconButton
                    tone="glass"
                    icon="bell-outline"
                    label={t('topBar.bell')}
                    badge={unread}
                    onPress={() => router.push('/alerts')}
                  />
                </TourTarget>
                <TourTarget id="top.menu" onGuidePress={() => setAccountOpen(true)}>
                  <IconButton
                    tone="glass"
                    icon="menu"
                    label={t('topBar.menu')}
                    onPress={() => setAccountOpen(true)}
                  />
                </TourTarget>
              </>
            )}
          </View>
        </SafeAreaView>
      </View>
      <Wave color={below} />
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
const TRACK_HEIGHT = 36;
const KNOB_INSET = 3;
const KNOB_WIDTH = LANG_TRACK_WIDTH / 2 - KNOB_INSET;

/**
 * The language switch on every family tab: a frosted track reading বাং | EN (each in its own
 * script, so it can be found from either language) with a white knob that slides to the language in
 * use. One tap flips it. Same effect as the choice in Settings.
 */
function LanguageToggle() {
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
      <View style={styles.track}>
        <Animated.View style={[styles.knob, knob]} />
        <Text variant="labelLarge" style={[styles.langText, !english && styles.langTextOn]}>
          বাং
        </Text>
        <Text variant="labelLarge" style={[styles.langText, english && styles.langTextOn]}>
          EN
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  /** A row that shrinks, like the bar itself, so a long name is cut short and not the buttons. */
  profile: { flexDirection: 'row', flexShrink: 1 },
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
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  knob: {
    position: 'absolute',
    left: KNOB_INSET - 1,
    top: KNOB_INSET - 1,
    width: KNOB_WIDTH,
    height: TRACK_HEIGHT - KNOB_INSET * 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainerLowest,
  },
  langText: {
    flex: 1,
    textAlign: 'center',
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 17,
  },
  langTextOn: { color: colors.primary },
  wrap: { backgroundColor: colors.background },
  green: { backgroundColor: colors.primary, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 20,
    paddingRight: 14,
    paddingTop: 12,
    paddingBottom: 4,
    minHeight: MIN_TOUCH + 8,
  },
});
