import { useFocusEffect, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { AdherenceRing } from '../../src/components/AdherenceRing';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { ContourLines } from '../../src/components/Decor';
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
import { bucketWord, toBn, type Bucket } from '../../src/utils/bangla';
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
      <View style={{ gap: 2 }}>
        <Text variant="headlineMedium" accessibilityRole="header">
          {locked && lockedProfile
            ? `${greeting}, ${lockedProfile.name}`
            : userName
              ? `${greeting}, ${userName}`
              : greeting}
        </Text>
        <Text variant="bodyLarge" color="onSurfaceVariant">
          {formatDateBn(now)}
        </Text>
      </View>

      {doses.length > 0 ? (
        <View style={styles.hero}>
          <ContourLines opacity={0.28} />
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="titleMedium" style={{ color: colors.sand }}>
                {t('home.title')}
              </Text>
              <Text variant="headlineSmall" style={{ color: colors.onPrimary }}>
                {pending.length > 0
                  ? t('home.dosesLeft', { n: toBn(pending.length) })
                  : t('home.allDone')}
              </Text>
            </View>
            <AdherenceRing
              percent={data?.adherenceRate}
              label={t('home.adherence')}
              size={88}
              onDark
            />
          </View>
          {next ? (
            <View style={styles.next}>
              <View style={styles.nextIcon}>
                <Icon name="alarm" size={24} color="primary" />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="caption" style={{ color: colors.onPrimary }}>
                  {t('home.nextDose')}
                </Text>
                <Text variant="titleMedium" style={{ color: colors.onPrimary }} numberOfLines={2}>
                  {formatTimeBn(next.dueAt)} ·{' '}
                  {medicineNames(next.medicine, next.medicineBn).primary}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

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
        grouped.map((g) => (
          <View key={g.bucket} style={{ gap: 12 }}>
            <View style={styles.bucket}>
              <IconTile icon={BUCKET_ICON[g.bucket]} tint={BUCKET_TINT[g.bucket]} size={40} />
              <Text variant="titleLarge" accessibilityRole="header">
                {bucketWord(g.bucket)}
              </Text>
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
        ))
      )}

      {/* Quick actions after the doses: taking today's medicine is the first job here. */}
      <View style={{ gap: 12 }}>
        <SectionTitle>{t('home.quickTitle')}</SectionTitle>
        <View style={styles.tiles}>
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
                icon="stethoscope"
                tint="rose"
                label={t('home.tiles.symptoms')}
                onPress={() => router.push('/symptoms')}
              />
              <ActionTile
                icon="chat-question-outline"
                tint="lilac"
                label={t('home.tiles.ask')}
                onPress={() => router.push('/voice')}
              />
            </>
          )}
          <ActionTile
            icon="pill-multiple"
            tint="peach"
            label={t('home.tiles.find')}
            onPress={() => router.push('/(tabs)/explore')}
          />
        </View>
      </View>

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
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 20, paddingBottom: 32 },
  hero: {
    backgroundColor: colors.primary,
    borderRadius: 26,
    padding: 18,
    gap: 16,
    overflow: 'hidden',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  nextIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { flexDirection: 'row', gap: 8 },
  bucket: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
