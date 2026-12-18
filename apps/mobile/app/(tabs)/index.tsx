import { useFocusEffect, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { DayArc } from '../../src/components/DayArc';
import { DoseSheet } from '../../src/components/DoseDay';
import {
  GettingStarted,
  AddMedicinesCard,
  NothingToday,
  ReminderPreview,
} from '../../src/components/GettingStarted';
import {
  ActionTile,
  Banner,
  EmptyState,
  ErrorState,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { Enter, ShimmerBar } from '../../src/components/Motion';
import { TipCard } from '../../src/components/TipCard';
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { useMainGuide } from '../../src/hooks/useGuide';
import {
  canActOn,
  useActiveProfile,
  useCircle,
  useDoseAction,
  useHasPrescriptions,
  useHeldDoses,
  useMemberPhone,
  useNow,
  usePremium,
  useTodayDoses,
} from '../../src/hooks/queries';
import { useT, type TKey } from '../../src/i18n';
import { getReminderHealth, remindersReady } from '../../src/notifications/reminders';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { colors } from '../../src/theme/colors';
import { dhakaDateKey, formatDateBn } from '../../src/utils/dates';
import { errorMessage } from '../../src/utils/errors';

/** Greeting by the device's clock, the same clock the sky on the day arc follows. */
function greetingKey(now: number): TKey {
  const h = new Date(now).getHours();
  if (h >= 4 && h < 12) return 'home.greeting.morning';
  if (h >= 12 && h < 15) return 'home.greeting.noon';
  if (h >= 15 && h < 18) return 'home.greeting.afternoon';
  return 'home.greeting.evening';
}

/**
 * Screen 1: Home, built around the one thing to do next. From the top:
 *   - the day arc: the greeting on a sky that follows the clock, the sun where the time is now and
 *     each part of the day's medicines as a stop on its path (tap one to see them),
 *   - quick actions, then the tip of the day. The full day is one tap away in Schedule.
 * With nothing today it says what comes next: the next dose if there is one, else the steps that
 * make the app useful (Getting started) and a picture of what a reminder looks like.
 */
export default function Home() {
  const t = useT();
  const userName = useSession((s) => s.user?.name);
  const { profile, profiles, isLoading: loadingProfile } = useActiveProfile();
  const { data: circle } = useCircle();
  const premium = usePremium();
  const history = useHasPrescriptions();
  // A phone kept for one member: their doses, big, and no scanning or managing.
  const { member: locked, memberProfile: lockedProfile } = useMemberPhone();
  const { data, isLoading, isError, error, refetch, isRefetching } = useTodayDoses(profile?.id);
  const now = useNow();
  const today = dhakaDateKey(now);
  const act = useDoseAction(profile?.id);
  const reminderStyle = useSettings((s) => s.reminderStyle);
  // null until checked, so neither the banner nor the Getting started step flashes the wrong state.
  const [batteryOk, setBatteryOk] = useState<boolean | null>(null);
  const [sheet, setSheet] = useState<{ dose: Dose; skip: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getReminderHealth().then((h) => setBatteryOk(remindersReady(h, reminderStyle)));
    }, [reminderStyle]),
  );

  // The query also brings tomorrow (for the device alarms): Home is about today.
  const todays = useMemo(
    () =>
      (data?.doses ?? [])
        .filter((d) => dhakaDateKey(d.dueAt) === today)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [data, today],
  );
  const doses = useHeldDoses(todays);
  // The query also brings tomorrow: with nothing today, the first dose still to come.
  const nextLater = useMemo(
    () =>
      (data?.doses ?? [])
        .filter((d) => dhakaDateKey(d.dueAt) > today && d.status === 'SCHEDULED')
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0],
    [data, today],
  );
  const canAct = canActOn(profile);
  const greeting = t(greetingKey(now));
  const name = locked && lockedProfile ? lockedProfile.name : userName;
  // Someone else's routine is open (the dropdown): say so, so nobody marks the wrong person's dose.
  const otherProfile = !locked && profile && profile.relationship !== 'SELF' ? profile : null;
  const openDose = (dose: Dose, skip = false) => setSheet({ dose, skip });

  const loaded = !(loadingProfile || (isLoading && !data)) && !(isError && !data);
  // The user's own routine with nothing today and nothing coming up.
  const ownEmpty = loaded && !locked && !otherProfile && doses.length === 0 && !nextLater;
  // Getting started is for an account that has never added a medicine: only on the server's clear
  // "no prescriptions", so someone between courses never sees the first-run steps.
  const starting = ownEmpty && history.data === false;
  // An add-medicines card is on screen (Getting started or the plain one): it holds Scan already.
  const addCardShown = loaded && !locked && doses.length === 0 && !nextLater;
  const familyAtLimit =
    !!circle &&
    circle.circle.tier === 'FREE' &&
    profiles.length >= (circle.circle.maxProfiles ?? 2);
  // Once it is settled which cards this Home shows, so the guide knows which buttons there are.
  useMainGuide(loaded && !(ownEmpty && history.isPending));

  return (
    <TourScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          colors={[colors.primary]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.sky}>
        <TourTarget id="home.day">
          <DayArc
            doses={doses}
            now={now}
            date={formatDateBn(now)}
            title={name ? `${greeting}, ${name}` : greeting}
            subtitle={otherProfile ? t('home.forProfile', { name: otherProfile.name }) : null}
            canAct={canAct}
            act={act}
            onOpen={(d) => openDose(d)}
          />
        </TourTarget>
        {/* Along the foot of the box, so a refresh never pushes the sky away from the top bar. */}
        {isRefetching ? (
          <View style={styles.syncing} pointerEvents="none">
            <ShimmerBar label={t('common.loading')} />
          </View>
        ) : null}
      </View>

      {/* What needs fixing comes before everything else. */}
      {act.isError ? (
        <Banner icon="alert-circle-outline" text={errorMessage(act.error, t)} />
      ) : null}
      {data?.fromCache ? (
        <Banner icon="wifi-off" text={t('home.offlineBanner')} tone="mint" />
      ) : null}
      {/* While Getting started shows, its own reminders step carries this. */}
      {batteryOk === false && !starting ? (
        <TourTarget id="home.reminders">
          <Banner
            text={t('home.batteryBanner')}
            actionLabel={t('home.batteryFix')}
            onAction={() => router.push('/battery-setup')}
          />
        </TourTarget>
      ) : null}
      {locked && lockedProfile ? (
        <Banner
          icon="cellphone-lock"
          tone="mint"
          text={t('member.note', { name: lockedProfile.name })}
        />
      ) : null}

      {loadingProfile || (isLoading && !data) ? (
        <Loading label={t('common.loading')} />
      ) : isError && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : doses.length > 0 ? null : nextLater ? (
        <NothingToday next={nextLater} />
      ) : locked ? (
        <EmptyState icon="pill" title={t('home.empty')} />
      ) : otherProfile ? (
        <AddMedicinesCard
          title={t('home.start.forOther', { name: otherProfile.name })}
          hint={t('home.start.medicineHint')}
        />
      ) : history.isPending ? (
        // Not known yet whether this account is new: wait rather than flash the wrong card.
        <Loading label={t('common.loading')} />
      ) : starting ? (
        <GettingStarted
          remindersOk={batteryOk}
          familyCount={profiles.length}
          familyAtLimit={familyAtLimit}
          premium={premium}
        />
      ) : (
        <AddMedicinesCard title={t('home.start.noneNow')} hint={t('home.start.noneNowHint')} />
      )}

      {/* Scan and help stay one tap away; an add-medicines card already holds Scan, so not twice. */}
      {/* None of them are for a member's phone: scanning, the AI on the admin's account, and orders. */}
      {locked ? null : (
        <Enter index={2} style={{ gap: 10 }}>
          <SectionTitle>{t('home.quickTitle')}</SectionTitle>
          <View style={styles.tiles}>
            {addCardShown ? null : (
              <TourTarget id="home.scan" style={styles.tile}>
                <ActionTile
                  icon="line-scan"
                  tint="sky"
                  label={t('home.tiles.scan')}
                  onPress={() => router.push('/scan')}
                />
              </TourTarget>
            )}
            <TourTarget id="home.symptoms" style={styles.tile}>
              <ActionTile
                icon="heart-pulse"
                tint="rose"
                label={t('home.tiles.symptoms')}
                onPress={() => router.push('/symptoms')}
              />
            </TourTarget>
            <TourTarget id="home.ask" style={styles.tile}>
              <ActionTile
                icon="microphone-outline"
                tint="lilac"
                label={t('home.tiles.ask')}
                onPress={() => router.push('/voice')}
              />
            </TourTarget>
            <TourTarget id="home.orders" style={styles.tile}>
              <ActionTile
                icon="clipboard-text-outline"
                tint="mint"
                label={t('home.tiles.orders')}
                onPress={() => router.push('/orders')}
              />
            </TourTarget>
          </View>
        </Enter>
      )}

      {starting ? (
        <Enter index={3}>
          <ReminderPreview />
        </Enter>
      ) : null}

      <Enter index={starting ? 4 : 3}>
        <TourTarget id="home.tip">
          <TipCard now={now} />
        </TourTarget>
      </Enter>

      <DoseSheet
        // The live one, so the open sheet follows its answer and Undo.
        dose={sheet ? (doses.find((d) => d.id === sheet.dose.id) ?? sheet.dose) : null}
        skip={sheet?.skip}
        canAct={canAct}
        now={now}
        act={act}
        onClose={() => setSheet(null)}
      />
    </TourScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 18, paddingBottom: 32 },
  /** Edge to edge: out past the page margin, flush with the top bar. */
  sky: { marginHorizontal: -20 },
  syncing: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  tiles: { flexDirection: 'row', gap: 6 },
  tile: { flex: 1 },
});
