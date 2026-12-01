import { useFocusEffect, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { AdherenceRing } from '../../src/components/AdherenceRing';
import { BottomSheet } from '../../src/components/BottomSheet';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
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
  useDoseAction,
  useNow,
  useTodayDoses,
} from '../../src/hooks/queries';
import { useT, type TKey } from '../../src/i18n';
import { errorMessage } from '../../src/utils/errors';
import { getReminderHealth } from '../../src/notifications/reminders';
import { useSession } from '../../src/store/session';
import { colors, themedStyles } from '../../src/theme/colors';
import { radius } from '../../src/theme/spacing';
import { bucketWord, toBn, type Bucket } from '../../src/utils/bangla';
import { bucketOfInstant, dhakaParts, formatDateBn, formatTimeBn } from '../../src/utils/dates';
import { medicineNames } from '../../src/utils/drug';
import { useTheme } from '../../src/theme/useTheme';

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
  useTheme();
  const t = useT();
  const userName = useSession((s) => s.user?.name);
  const { profile, isLoading: loadingProfile } = useActiveProfile();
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
      style={{ flex: 1 }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          colors={[colors.accent]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <View style={{ gap: 4 }}>
        <Text variant="bodyLarge" color="onSurfaceVariant">
          {formatDateBn(now)}
        </Text>
        <Text variant="headlineLarge" accessibilityRole="header">
          {greeting}
          {userName ? <Text variant="headlineLarge" color="accent">{`, ${userName}`}</Text> : null}
        </Text>
      </View>

      {doses.length > 0 ? (
        <Card tone="lime" style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="bodyMedium" style={{ color: colors.onPrimary, opacity: 0.72 }}>
                {t('home.title')}
              </Text>
              <Text variant="headlineLarge" style={{ color: colors.onPrimary }}>
                {pending.length > 0
                  ? t('home.dosesLeft', { n: toBn(pending.length) })
                  : t('home.allDone')}
              </Text>
            </View>
            <AdherenceRing
              percent={data?.adherenceRate}
              label={t('home.adherence')}
              size={88}
              onLime
            />
          </View>
          {next ? (
            <View style={styles.next}>
              <View style={styles.nextIcon}>
                <Icon name="alarm" size={22} color="onPrimary" />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="caption" style={{ color: colors.primary }}>
                  {t('home.nextDose')}
                </Text>
                <Text variant="titleMedium" style={{ color: '#F5F6F1' }} numberOfLines={2}>
                  {formatTimeBn(next.dueAt)} ·{' '}
                  {medicineNames(next.medicine, next.medicineBn).primary}
                </Text>
              </View>
            </View>
          ) : null}
        </Card>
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

      <View style={{ gap: 12 }}>
        <SectionTitle>{t('home.quickTitle')}</SectionTitle>
        <View style={styles.tiles}>
          <ActionTile
            featured
            layout="tall"
            icon="line-scan"
            label={t('home.tiles.scan')}
            onPress={() => router.push('/scan')}
          />
          <View style={styles.tileColumn}>
            <ActionTile
              icon="stethoscope"
              label={t('home.tiles.symptoms')}
              onPress={() => router.push('/symptoms')}
            />
            <ActionTile
              icon="chat-question-outline"
              label={t('home.tiles.ask')}
              onPress={() => router.push('/voice')}
            />
          </View>
        </View>
        <ActionTile
          layout="wide"
          icon="pill-multiple"
          label={t('home.tiles.find')}
          onPress={() => router.push('/(tabs)/explore')}
        />
      </View>

      {!canAct ? <Banner icon="eye-outline" text={t('home.viewerNote')} tone="mint" /> : null}

      {loadingProfile || (isLoading && !data) ? (
        <Loading label={t('common.loading')} />
      ) : isError && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : grouped.length === 0 ? (
        <EmptyState
          icon="pill"
          title={t('home.empty')}
          actionLabel={t('home.emptyAction')}
          onAction={() => router.push('/scan')}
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

const styles = themedStyles(() => ({
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 20, paddingBottom: 32 },
  hero: { padding: 20, gap: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    paddingRight: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.onPrimary,
  },
  nextIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { flexDirection: 'row', gap: 12 },
  tileColumn: { flex: 1, gap: 12 },
  bucket: { flexDirection: 'row', alignItems: 'center', gap: 10 },
}));
