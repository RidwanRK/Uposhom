import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { Card } from '../../src/components/Card';
import { DoseList, PENDING, isTaken } from '../../src/components/DoseDay';
import { Banner, EmptyState, ErrorState, Loading } from '../../src/components/Misc';
import { Meter, PressableScale } from '../../src/components/Motion';
import { Text } from '../../src/components/Text';
import {
  canActOn,
  useActiveProfile,
  useDoseAction,
  useDoseRange,
  useNow,
} from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { errorMessage } from '../../src/utils/errors';
import { colors } from '../../src/theme/colors';
import { MIN_TOUCH, radius } from '../../src/theme/spacing';
import { toBn } from '../../src/utils/bangla';
import {
  dateKeyInstant,
  dhakaDateKey,
  dhakaParts,
  formatDateBn,
  shiftDateKey,
  weekdayShort,
} from '../../src/utils/dates';

/** The days the strip shows: a week back (what was taken) and the 14-day window ahead. */
const PAST_DAYS = 7;
const AHEAD_DAYS = 14;
const CHIP_WIDTH = 60;
const CHIP_GAP = 8;

type DayState = 'none' | 'done' | 'missed' | 'open';

/** The dot under a day: all taken, something missed or skipped, or still to come. */
function dayState(doses: Dose[]): DayState {
  if (doses.length === 0) return 'none';
  if (doses.some((d) => d.status === 'MISSED' || d.status === 'SKIPPED')) return 'missed';
  if (doses.every(isTaken)) return 'done';
  return 'open';
}

const DOT: Record<DayState, string> = {
  none: 'transparent',
  done: colors.taken,
  missed: colors.snooze,
  open: colors.outline,
};

/**
 * The Schedule tab: one day's medicines in full (every dose, by time of day, with what was answered),
 * chosen from a strip of days, the last week and the two weeks ahead (Medisafe's and Google
 * Calendar's day strip). Doses can be answered only on today's page; past days are a record and
 * coming days a plan.
 */
export default function Schedule() {
  const t = useT();
  const now = useNow();
  const today = dhakaDateKey(now);
  const { profile, isLoading: loadingProfile } = useActiveProfile();
  const pastFrom = shiftDateKey(today, -PAST_DAYS);
  const past = useDoseRange(profile?.id, pastFrom, PAST_DAYS);
  const ahead = useDoseRange(profile?.id, today, AHEAD_DAYS);
  const act = useDoseAction(profile?.id);
  const [selected, setSelected] = useState(today);
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);

  const days = useMemo(
    () => Array.from({ length: PAST_DAYS + AHEAD_DAYS }, (_, i) => shiftDateKey(pastFrom, i)),
    [pastFrom],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Dose[]>();
    // By id: a server without `from` answers both ranges from today, and a dose must show once.
    const unique = new Map(
      [...(past.data?.doses ?? []), ...(ahead.data?.doses ?? [])].map((d) => [d.id, d]),
    );
    for (const d of unique.values()) {
      const key = dhakaDateKey(d.dueAt);
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return map;
  }, [past.data, ahead.data]);

  // A day that scrolled out of the window (the app left open past midnight) falls back to today.
  const day = days.includes(selected) ? selected : today;
  const doses = byDay.get(day) ?? [];
  const isToday = day === today;
  const isPast = day < today;
  const loading = loadingProfile || (isPast ? past.isLoading : ahead.isLoading);
  const failed = isPast ? past : ahead;

  const taken = doses.filter(isTaken).length;
  const missed = doses.filter((d) => d.status === 'MISSED' || d.status === 'SKIPPED').length;
  const left = doses.filter((d) => PENDING.has(d.status)).length;

  const relative =
    day === today
      ? t('schedule.today')
      : day === shiftDateKey(today, -1)
        ? t('schedule.yesterday')
        : day === shiftDateKey(today, 1)
          ? t('schedule.tomorrow')
          : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={past.isRefetching || ahead.isRefetching}
          onRefresh={() => {
            void past.refetch();
            void ahead.refetch();
          }}
          colors={[colors.primary]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <View style={{ gap: 2 }}>
        <Text variant="headlineLarge" accessibilityRole="header">
          {t('schedule.title')}
        </Text>
        {profile ? (
          <Text variant="bodyMedium">{t('schedule.subtitle', { name: profile.name })}</Text>
        ) : null}
      </View>

      {/* The day strip bleeds to the screen edges; it opens on today. */}
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.strip}
        contentContainerStyle={styles.stripContent}
        accessibilityLabel={t('schedule.stripLabel')}
        onLayout={(e) => {
          const view = e.nativeEvent.layout.width;
          const x = PAST_DAYS * (CHIP_WIDTH + CHIP_GAP) - (view - CHIP_WIDTH) / 2 + 20;
          strip.current?.scrollTo({ x: Math.max(0, x), animated: false });
        }}
      >
        {days.map((key) => {
          const at = dateKeyInstant(key);
          const on = key === day;
          const state = dayState(byDay.get(key) ?? []);
          const count = byDay.get(key)?.length ?? 0;
          return (
            <PressableScale
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t('schedule.dayA11y', {
                date: formatDateBn(at),
                n: toBn(count),
              })}
              onPress={() => setSelected(key)}
              style={[styles.chip, on && styles.chipOn, key === today && !on && styles.chipToday]}
            >
              <Text
                variant="labelSmall"
                style={{ color: on ? colors.onPrimary : colors.onSurfaceVariant }}
              >
                {weekdayShort(at)}
              </Text>
              <Text
                variant="titleLarge"
                style={{ color: on ? colors.onPrimary : colors.onSurface }}
              >
                {toBn(dhakaParts(at).day)}
              </Text>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: on && state !== 'none' ? colors.onPrimary : DOT[state] },
                ]}
              />
            </PressableScale>
          );
        })}
      </ScrollView>
      <Text variant="caption">{t('schedule.window')}</Text>

      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          {relative ? (
            <Text variant="labelSmall" style={{ color: colors.primary }}>
              {relative}
            </Text>
          ) : null}
          <Text variant="titleLarge">{formatDateBn(dateKeyInstant(day))}</Text>
          <Text variant="bodyMedium">{t('schedule.medicines', { n: toBn(doses.length) })}</Text>
        </View>
        {doses.length > 0 ? (
          <>
            <Meter value={taken / doses.length} />
            <View style={styles.stats}>
              <Stat value={taken} label={t('schedule.taken')} color={colors.taken} />
              {isPast || missed > 0 ? (
                <Stat value={missed} label={t('schedule.missed')} color={colors.snooze} />
              ) : null}
              {isPast ? null : (
                <Stat
                  value={left}
                  label={isToday ? t('schedule.left') : t('schedule.planned')}
                  color={colors.onSurfaceVariant}
                />
              )}
            </View>
          </>
        ) : null}
      </Card>

      {act.isError ? (
        <Banner icon="alert-circle-outline" text={errorMessage(act.error, t)} />
      ) : null}
      {!isToday && doses.length > 0 ? (
        <Banner
          icon={isPast ? 'history' : 'calendar-clock-outline'}
          tone="mint"
          text={isPast ? t('schedule.pastNote') : t('schedule.futureNote')}
        />
      ) : null}
      {isToday && !canActOn(profile) ? (
        <Banner icon="eye-outline" text={t('home.viewerNote')} tone="mint" />
      ) : null}

      {loading && doses.length === 0 ? (
        <Loading label={t('common.loading')} />
      ) : failed.isError && !failed.data ? (
        <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
      ) : doses.length === 0 ? (
        <EmptyState icon="calendar-blank-outline" title={t('schedule.empty')} />
      ) : (
        <DoseList doses={doses} canAct={isToday && canActOn(profile)} now={now} act={act} />
      )}
    </ScrollView>
  );
}

function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="headlineMedium" style={{ color }}>
        {toBn(value)}
      </Text>
      <Text variant="labelSmall">{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 16, paddingBottom: 32 },
  strip: { marginHorizontal: -20 },
  stripContent: { paddingHorizontal: 20, gap: CHIP_GAP },
  chip: {
    width: CHIP_WIDTH,
    minHeight: MIN_TOUCH + 24,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 8,
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipToday: { borderColor: colors.primary, borderWidth: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  stats: { flexDirection: 'row', gap: 12 },
});
