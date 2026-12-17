import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import { AddMedicineSheet } from '../../src/components/AddMedicineSheet';
import { DoseList, answerable, isTaken } from '../../src/components/DoseDay';
import { Banner, EmptyState, ErrorState, Loading } from '../../src/components/Misc';
import { Meter, PressableScale } from '../../src/components/Motion';
import { PillButton } from '../../src/components/PillButton';
import { Text } from '../../src/components/Text';
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import {
  canActOn,
  useActiveProfile,
  useDoseAction,
  useDoseRange,
  useHeldDoses,
  useMemberPhone,
  useNow,
} from '../../src/hooks/queries';
import { tCount, useT } from '../../src/i18n';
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
const CHIP_WIDTH = 46;
const CHIP_GAP = 4;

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
  const [adding, setAdding] = useState(false);
  // A member's own phone adds nothing: that is the admin's.
  const { member } = useMemberPhone();
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);

  const days = useMemo(
    () => Array.from({ length: PAST_DAYS + AHEAD_DAYS }, (_, i) => shiftDateKey(pastFrom, i)),
    [pastFrom],
  );
  const loaded = useMemo(() => {
    // By id: a server without `from` answers both ranges from today, and a dose must show once.
    const unique = new Map(
      [...(past.data?.doses ?? []), ...(ahead.data?.doses ?? [])].map((d) => [d.id, d]),
    );
    return [...unique.values()];
  }, [past.data, ahead.data]);
  const all = useHeldDoses(loaded);
  const byDay = useMemo(() => {
    const map = new Map<string, Dose[]>();
    for (const d of all) {
      const key = dhakaDateKey(d.dueAt);
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return map;
  }, [all]);

  // A day that scrolled out of the window (the app left open past midnight) falls back to today.
  const day = days.includes(selected) ? selected : today;
  const doses = byDay.get(day) ?? [];
  const isToday = day === today;
  const isPast = day < today;
  const loading = loadingProfile || (isPast ? past.isLoading : ahead.isLoading);
  const failed = isPast ? past : ahead;

  const taken = doses.filter(isTaken).length;
  const missed = doses.filter((d) => d.status === 'MISSED' || d.status === 'SKIPPED').length;
  const canAct = canActOn(profile);
  const note = isPast
    ? t('schedule.pastNote')
    : !isToday
      ? t('schedule.futureNote')
      : canAct
        ? null
        : t('home.viewerNote');

  const relative =
    day === today
      ? t('schedule.today')
      : day === shiftDateKey(today, -1)
        ? t('schedule.yesterday')
        : day === shiftDateKey(today, 1)
          ? t('schedule.tomorrow')
          : null;

  useGuide('dose', isToday && canAct && doses.some((d) => answerable(d, now)));

  return (
    <TourScrollView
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
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text variant="headlineLarge" accessibilityRole="header">
            {t('schedule.title')}
          </Text>
          {profile ? (
            <Text variant="caption">{t('schedule.subtitle', { name: profile.name })}</Text>
          ) : null}
        </View>
        {canAct && !member ? (
          <TourTarget id="schedule.add">
            <PillButton
              label={t('schedule.add')}
              icon="plus"
              accessibilityLabel={t('addMedicine.title')}
              onPress={() => setAdding(true)}
            />
          </TourTarget>
        ) : null}
      </View>

      {/* The day strip bleeds to the screen edges; it opens on today. */}
      <TourTarget id="schedule.days" style={styles.strip}>
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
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
                accessibilityLabel={tCount(t, 'schedule.dayA11y', count, {
                  date: formatDateBn(at),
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
                  variant="titleMedium"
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
      </TourTarget>

      {/* The day in one line and a thin bar: the list below is what matters. */}
      <View style={{ gap: 6 }}>
        <Text variant="titleMedium">
          {[relative, formatDateBn(dateKeyInstant(day))].filter(Boolean).join(' · ')}
        </Text>
        {doses.length > 0 ? (
          <>
            {day <= today ? <Meter value={taken / doses.length} height={4} /> : null}
            <Text variant="caption">
              {day > today
                ? tCount(t, 'schedule.medicines', doses.length)
                : t('schedule.takenOf', { n: toBn(taken), total: toBn(doses.length) })}
              {missed > 0 ? (
                <Text variant="caption" style={{ color: colors.snooze }}>
                  {` · ${t('schedule.missedCount', { n: toBn(missed) })}`}
                </Text>
              ) : null}
            </Text>
            {note ? <Text variant="caption">{note}</Text> : null}
          </>
        ) : null}
      </View>

      {act.isError ? (
        <Banner icon="alert-circle-outline" text={errorMessage(act.error, t)} />
      ) : null}
      {loading && doses.length === 0 ? (
        <Loading label={t('common.loading')} />
      ) : failed.isError && !failed.data ? (
        <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
      ) : doses.length === 0 ? (
        <EmptyState icon="calendar-blank-outline" title={t('schedule.empty')} />
      ) : (
        <DoseList doses={doses} canAct={isToday && canAct} now={now} act={act} />
      )}

      <AddMedicineSheet visible={adding} onClose={() => setAdding(false)} />
    </TourScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, gap: 14, paddingBottom: 32 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  strip: { marginHorizontal: -20 },
  stripContent: { paddingHorizontal: 20, gap: CHIP_GAP },
  chip: {
    width: CHIP_WIDTH,
    minHeight: MIN_TOUCH,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipToday: { borderColor: colors.primary },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2 },
});
