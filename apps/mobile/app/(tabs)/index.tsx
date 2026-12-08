import { useFocusEffect, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { DayArc } from '../../src/components/DayArc';
import { DoseSheet } from '../../src/components/DoseDay';
import { TipCard } from '../../src/components/HomeWidgets';
import { ActionTile, Banner, EmptyState, ErrorState, Loading } from '../../src/components/Misc';
import { Enter, ShimmerBar } from '../../src/components/Motion';
import {
  canActOn,
  useActiveProfile,
  useDoseAction,
  useMemberPhone,
  useNow,
  useTodayDoses,
} from '../../src/hooks/queries';
import { useT, type TKey } from '../../src/i18n';
import { getReminderHealth } from '../../src/notifications/reminders';
import { useSession } from '../../src/store/session';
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
 */
export default function Home() {
  const t = useT();
  const userName = useSession((s) => s.user?.name);
  const { profile, isLoading: loadingProfile } = useActiveProfile();
  // A phone kept for one member: their doses, big, and no scanning or managing.
  const { member: locked, memberProfile: lockedProfile } = useMemberPhone();
  const { data, isLoading, isError, error, refetch, isRefetching } = useTodayDoses(profile?.id);
  const now = useNow();
  const today = dhakaDateKey(now);
  const act = useDoseAction(profile?.id);
  const [batteryOk, setBatteryOk] = useState(true);
  const [sheet, setSheet] = useState<{ dose: Dose; skip: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getReminderHealth().then((h) =>
        setBatteryOk(!h.supported || (h.notifications && h.exactAlarms && h.batteryExempt)),
      );
    }, []),
  );

  // The query also brings tomorrow (for the device alarms): Home is about today.
  const doses = useMemo(
    () =>
      (data?.doses ?? [])
        .filter((d) => dhakaDateKey(d.dueAt) === today)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [data, today],
  );
  const canAct = canActOn(profile);
  const greeting = t(greetingKey(now));
  const name = locked && lockedProfile ? lockedProfile.name : userName;
  // Someone else's routine is open (the dropdown): say so, so nobody marks the wrong person's dose.
  const otherProfile = !locked && profile && profile.relationship !== 'SELF' ? profile : null;
  const openDose = (dose: Dose, skip = false) => setSheet({ dose, skip });

  return (
    <ScrollView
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
      {isRefetching ? <ShimmerBar label={t('common.loading')} /> : null}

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

      {/* What needs fixing comes before everything else. */}
      {act.isError ? (
        <Banner icon="alert-circle-outline" text={errorMessage(act.error, t)} />
      ) : null}
      {data?.fromCache ? (
        <Banner icon="wifi-off" text={t('home.offlineBanner')} tone="mint" />
      ) : null}
      {!batteryOk ? (
        <Banner
          text={t('home.batteryBanner')}
          actionLabel={t('home.batteryFix')}
          onAction={() => router.push('/battery-setup')}
        />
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
      ) : doses.length === 0 ? (
        <EmptyState
          icon="pill"
          title={t('home.empty')}
          {...(locked
            ? {}
            : { actionLabel: t('home.emptyAction'), onAction: () => router.push('/scan') })}
        />
      ) : null}

      {/* Scan and help stay one tap away. */}
      <Enter index={2} style={styles.tiles}>
        {locked ? null : (
          <ActionTile
            icon="line-scan"
            tint="sky"
            label={t('home.tiles.scan')}
            onPress={() => router.push('/scan')}
          />
        )}
        {/* Symptom checks and questions use the AI on the admin's account: not from a member's phone. */}
        {locked ? null : (
          <>
            <ActionTile
              icon="heart-pulse"
              tint="rose"
              label={t('home.tiles.symptoms')}
              onPress={() => router.push('/symptoms')}
            />
            <ActionTile
              icon="microphone-outline"
              tint="lilac"
              label={t('home.tiles.ask')}
              onPress={() => router.push('/voice')}
            />
          </>
        )}
        <ActionTile
          icon="pill-multiple"
          tint="mint"
          label={t('home.tiles.find')}
          onPress={() => router.push('/(tabs)/explore')}
        />
      </Enter>

      <Enter index={3}>
        <TipCard now={now} />
      </Enter>

      <DoseSheet
        dose={sheet?.dose ?? null}
        skip={sheet?.skip}
        canAct={canAct}
        now={now}
        act={act}
        onClose={() => setSheet(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 16, paddingBottom: 32 },
  tiles: { flexDirection: 'row', gap: 6 },
});
