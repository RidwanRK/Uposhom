import { useFocusEffect, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { Dose } from '@uposhom/shared';
import { AdherenceRing } from '../../src/components/AdherenceRing';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { BUCKET_ICON, BUCKET_TINT, DoseCard } from '../../src/components/DoseCard';
import { FactsCarousel } from '../../src/components/FactsCarousel';
import { Icon } from '../../src/components/Icon';
import {
  ActionTile,
  Banner,
  EmptyState,
  ErrorState,
  IconTile,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { Enter, Meter, ShimmerBar, useDelayedSwap } from '../../src/components/Motion';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import {
  canActOn,
  useActiveProfile,
  useMemberPhone,
  useDoseAction,
  useNow,
  useTodayDoses,
} from '../../src/hooks/queries';
import { useT, type TKey } from '../../src/i18n';
import { errorMessage } from '../../src/utils/errors';
import { getReminderHealth } from '../../src/notifications/reminders';
import { useSession } from '../../src/store/session';
import { colors } from '../../src/theme/colors';
import { radius } from '../../src/theme/spacing';
import { bucketWord, formatPercentBn, toBn, type Bucket } from '../../src/utils/bangla';
import { bucketOfInstant, dhakaParts, formatDateBn, formatTimeBn } from '../../src/utils/dates';
import { medicineNames } from '../../src/utils/drug';

const BUCKETS: Bucket[] = ['morning', 'noon', 'evening', 'night'];
const PENDING = new Set<Dose['status']>(['SCHEDULED', 'SNOOZED']);

/** Greeting by the wall clock in Dhaka. */
function greetingKey(now: number): TKey {
  const h = dhakaParts(now).hour;
  if (h >= 4 && h < 12) return 'home.greeting.morning';
  if (h >= 12 && h < 15) return 'home.greeting.noon';
  if (h >= 15 && h < 18) return 'home.greeting.afternoon';
  return 'home.greeting.evening';
}

/** Screen 1: Home dashboard, today's routine. */
export default function Home() {
  const t = useT();
  const userName = useSession((s) => s.user?.name);
  const { profile, isLoading: loadingProfile } = useActiveProfile();
  // A phone kept for one member: their doses, big, and no scanning or managing.
  const { member: locked, memberProfile: lockedProfile } = useMemberPhone();
  const { data, isLoading, isError, error, refetch, isRefetching } = useTodayDoses(profile?.id);
  const act = useDoseAction(profile?.id);
  const now = useNow();
  const [skipFor, setSkipFor] = useState<Dose | null>(null);
  const [batteryOk, setBatteryOk] = useState(true);
  // The pill moves at once; the list fades out, swaps after 160ms and fades back in (design.md).
  const [filter, setFilter] = useState<'all' | Bucket>('all');
  const { shown: shownFilter, style: listStyle } = useDelayedSwap(filter);

  useFocusEffect(
    useCallback(() => {
      void getReminderHealth().then((h) =>
        setBatteryOk(!h.supported || (h.notifications && h.exactAlarms && h.batteryExempt)),
      );
    }, []),
  );

  const doses = useMemo(
    () => [...(data?.doses ?? [])].sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [data],
  );
  const grouped = useMemo(
    () =>
      BUCKETS.map((b) => ({
        bucket: b,
        items: doses.filter((d) => bucketOfInstant(d.dueAt) === b),
      })).filter((g) => g.items.length > 0),
    [doses],
  );
  const pending = doses.filter((d) => PENDING.has(d.status));
  const next = pending[0];
  const canAct = canActOn(profile);

  const skipReasons = [
    t('dose.skipReasons.nausea'),
    t('dose.skipReasons.noMedicine'),
    t('dose.skipReasons.doctor'),
    t('dose.skipReasons.other'),
  ];

  const greeting = t(greetingKey(now));
  const takenCount = doses.filter((d) => d.status === 'TAKEN' || d.status === 'TAKEN_LATE').length;
  const filters = [
    { value: 'all' as const, label: t('home.filterAll') },
    ...grouped.map((g) => ({ value: g.bucket, label: bucketWord(g.bucket) })),
  ];
  // A filter for a time of day that no longer has doses falls back to all.
  const has = (f: 'all' | Bucket) => f === 'all' || grouped.some((g) => g.bucket === f);
  const pillValue = has(filter) ? filter : 'all';
  const listFilter = has(shownFilter) ? shownFilter : 'all';
  const visible = grouped.filter((g) => listFilter === 'all' || g.bucket === listFilter);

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

      <View style={{ gap: 2 }}>
        <Text variant="labelSmall">{formatDateBn(now)}</Text>
        <Text variant="displayLarge" accessibilityRole="header">
          {locked && lockedProfile
            ? `${greeting}, ${lockedProfile.name}`
            : userName
              ? `${greeting}, ${userName}`
              : greeting}
        </Text>
      </View>

      {doses.length > 0 ? (
        <Enter>
          <Card style={styles.hero} borderColor={colors.tintSky}>
            <View style={styles.heroTop}>
              {/* Honest progress: taken out of total, never "100% done" while doses remain. */}
              <AdherenceRing
                percent={(takenCount / doses.length) * 100}
                center={`${toBn(takenCount)} / ${toBn(doses.length)}`}
                label={t('home.adherence')}
                size={80}
              />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={styles.heroTitleRow}>
                  <Text variant="titleMedium" style={{ flexShrink: 1 }}>
                    {t('home.progressTitle')}
                  </Text>
                  {data?.adherenceRate != null ? (
                    <Text variant="labelSmall" style={{ color: colors.taken }}>
                      {t('home.onTime', { n: formatPercentBn(data.adherenceRate) })}
                    </Text>
                  ) : null}
                </View>
                <Meter value={takenCount / doses.length} />
                <Text variant="bodyMedium">
                  {pending.length > 0
                    ? t('home.dosesLeft', { n: toBn(pending.length) })
                    : t('home.allDone')}
                </Text>
              </View>
            </View>
            {next ? (
              <View style={styles.next}>
                <View style={styles.nextIcon}>
                  <Icon name="alarm" size={22} color="onTintSun" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="labelSmall" style={{ color: colors.onTintSun }}>
                    {t('home.nextIn')}
                  </Text>
                  <Text variant="titleMedium" numberOfLines={2}>
                    {medicineNames(next.medicine, next.medicineBn).primary}
                  </Text>
                </View>
                <View style={styles.nextTime}>
                  <Text variant="monoSmall" style={{ color: colors.onTintSun }}>
                    {formatTimeBn(next.dueAt)}
                  </Text>
                </View>
              </View>
            ) : null}
          </Card>
        </Enter>
      ) : null}

      {/* Scan and help stay one tap away, right under the day's progress. */}
      <Enter index={1} style={styles.tiles}>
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

      {!canAct ? <Banner icon="eye-outline" text={t('home.viewerNote')} tone="mint" /> : null}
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
      ) : grouped.length === 0 ? (
        <EmptyState
          icon="pill"
          title={t('home.empty')}
          {...(locked
            ? {}
            : { actionLabel: t('home.emptyAction'), onAction: () => router.push('/scan') })}
        />
      ) : (
        <View style={{ gap: 16 }}>
          <SectionTitle>{t('home.scheduleTitle')}</SectionTitle>
          {grouped.length > 1 ? (
            <Segmented options={filters} value={pillValue} onChange={setFilter} />
          ) : null}
          <Animated.View style={[{ gap: 16 }, listStyle]}>
            {visible.map((g) => {
              const left = g.items.filter((d) => PENDING.has(d.status)).length;
              return (
                <View key={g.bucket} style={{ gap: 8 }}>
                  <View style={styles.bucket}>
                    <IconTile icon={BUCKET_ICON[g.bucket]} tint={BUCKET_TINT[g.bucket]} size={32} />
                    <Text variant="titleMedium" accessibilityRole="header">
                      {bucketWord(g.bucket)}
                    </Text>
                    <Badge
                      tone={left === 0 ? 'green' : 'amber'}
                      label={
                        left === 0
                          ? t('home.bucketDone')
                          : t('home.bucketLeft', { n: toBn(left) })
                      }
                    />
                  </View>
                  {g.items.map((d) => (
                    <DoseCard
                      key={d.id}
                      dose={d}
                      canAct={canAct}
                      overdue={d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now}
                      onTaken={() => act.mutate({ dose: d, body: { action: 'TAKEN' } })}
                      onSnooze={() =>
                        act.mutate({ dose: d, body: { action: 'SNOOZE', snoozeMinutes: 15 } })
                      }
                      onSkip={() => setSkipFor(d)}
                    />
                  ))}
                </View>
              );
            })}
          </Animated.View>
        </View>
      )}

      <FactsCarousel />

      <BottomSheet visible={!!skipFor} onClose={() => setSkipFor(null)} title={t('dose.skipTitle')}>
        {skipReasons.map((reason) => (
          <Button
            key={reason}
            label={reason}
            variant="secondary"
            onPress={() => {
              if (skipFor)
                act.mutate({ dose: skipFor, body: { action: 'SKIP', skipReason: reason } });
              setSkipFor(null);
            }}
          />
        ))}
      </BottomSheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 16, paddingBottom: 32 },
  hero: { gap: 16 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.tintSun,
    borderWidth: 1,
    borderColor: 'rgba(189,201,196,0.6)',
  },
  nextIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextTime: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainerLowest,
  },
  tiles: { flexDirection: 'row', gap: 6 },
  bucket: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
