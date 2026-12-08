import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DOSE_ACTABLE_BEFORE_MINUTES, type Dose } from '@uposhom/shared';
import { TIPS } from '../data/tips';
import type { useDoseAction } from '../hooks/queries';
import { useLang, useT } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { bucketWord, toBn } from '../utils/bangla';
import { bucketOfInstant, dhakaParts, durationBn, formatTimeBn } from '../utils/dates';
import { medicineNames } from '../utils/drug';
import { Button } from './Button';
import { Card } from './Card';
import { ContourLines } from './Decor';
import { formIcon } from './DoseCard';
import { PENDING, isTaken } from './DoseDay';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './Motion';
import { Text } from './Text';

/** The server takes an answer from this long before a dose is due (shared with DOSE_RULES). */
export const ACTABLE_BEFORE_MIN = DOSE_ACTABLE_BEFORE_MINUTES;
const MINUTE = 60_000;

const canAnswer = (d: Dose, now: number) =>
  PENDING.has(d.status) && new Date(d.dueAt).getTime() - now <= ACTABLE_BEFORE_MIN * MINUTE;

// ---------------------------------------------------------------- now

/**
 * The hero: what to take now. The earliest dose not yet answered, with every medicine due at that
 * same minute (people take them together), a live countdown and one big Taken button. When the day
 * is answered it turns into a small celebration with tomorrow's first dose.
 */
export function NowCard({
  doses,
  now,
  canAct,
  act,
  tomorrowFirst,
  onOpen,
}: {
  doses: Dose[];
  now: number;
  canAct: boolean;
  act: ReturnType<typeof useDoseAction>;
  tomorrowFirst?: Dose;
  /** A dose tapped for its full card, or `skip` to go straight to the reasons. */
  onOpen: (dose: Dose, skip?: boolean) => void;
}) {
  const t = useT();
  const pending = doses.filter((d) => PENDING.has(d.status));
  const next = pending[0];

  if (!next) {
    const allTaken = doses.every(isTaken);
    return (
      <Card style={styles.done} borderColor={colors.takenSoft}>
        <View style={styles.doneIcon}>
          <Icon
            name={allTaken ? 'check-decagram' : 'check-circle-outline'}
            size={36}
            color="taken"
          />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="titleLarge">{allTaken ? t('home.allDoneTitle') : t('home.allDone')}</Text>
          {tomorrowFirst ? (
            <Text variant="caption">
              {t('home.tomorrowFirst', { time: formatTimeBn(tomorrowFirst.dueAt) })}
            </Text>
          ) : null}
        </View>
      </Card>
    );
  }

  const slot = pending.filter((d) => d.dueAt === next.dueAt);
  const mins = Math.round((new Date(next.dueAt).getTime() - now) / MINUTE);
  const late = mins < 0 && next.status === 'SCHEDULED';
  const answerable = canAct && canAnswer(next, now);
  const when = late
    ? t('home.lateBy', { d: durationBn(-mins) })
    : mins <= 5
      ? t('home.nowDue')
      : t('home.inTime', { d: durationBn(mins) });

  const takeAll = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    for (const d of slot) act.mutate({ dose: d, body: { action: 'TAKEN' } });
  };

  return (
    <View style={styles.hero}>
      <ContourLines opacity={0.18} />
      <View style={styles.heroTop}>
        <View style={[styles.whenChip, late && { backgroundColor: colors.snoozeSoft }]}>
          <Icon
            name={late ? 'alarm-light-outline' : 'alarm'}
            size={18}
            color={late ? colors.onSnoozeSoft : colors.onPrimary}
          />
          <Text
            variant="labelLarge"
            style={{ color: late ? colors.onSnoozeSoft : colors.onPrimary }}
          >
            {when}
          </Text>
        </View>
        <Text variant="headlineMedium" style={{ color: colors.onPrimary }}>
          {formatTimeBn(next.dueAt)}
        </Text>
      </View>

      {slot.length > 1 ? (
        <Text variant="labelLarge" style={{ color: colors.onPrimary, opacity: 0.85 }}>
          {t('home.sameTime', { n: toBn(slot.length) })}
        </Text>
      ) : null}

      <View style={{ gap: 8 }}>
        {slot.map((d) => {
          const names = medicineNames(d.medicine, d.medicineBn);
          return (
            <PressableScale
              key={d.id}
              accessibilityRole="button"
              accessibilityLabel={names.primary}
              onPress={() => onOpen(d)}
              style={styles.medRow}
            >
              <View style={styles.medIcon}>
                <Icon name={formIcon(d.form)} size={24} color="primary" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleLarge" style={{ color: colors.onPrimary }} numberOfLines={2}>
                  {names.primary}
                </Text>
                <Text variant="caption" style={{ color: colors.onPrimary, opacity: 0.85 }}>
                  {[
                    // The name often carries the strength already ("Napa Extra 500mg+65mg").
                    d.strength && !names.primary.includes(d.strength) ? d.strength : null,
                    mealText(t, d),
                    d.isCritical ? t('dose.critical') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {answerable && slot.length > 1 ? (
                <CheckButton
                  label={t('home.tapToTake', { name: names.primary })}
                  onDark
                  onPress={() => act.mutate({ dose: d, body: { action: 'TAKEN' } })}
                />
              ) : (
                <Icon name="chevron-right" size={22} color={colors.onPrimary} />
              )}
            </PressableScale>
          );
        })}
      </View>

      {answerable ? (
        <View style={{ gap: 10 }}>
          <Button
            label={slot.length > 1 ? t('home.takeAll') : t('dose.markTaken')}
            variant="light"
            size="lg"
            icon="check-bold"
            onPress={takeAll}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <HeroAction
              icon="alarm-snooze"
              label={t('dose.snooze')}
              onPress={() => {
                for (const d of slot) {
                  act.mutate({ dose: d, body: { action: 'SNOOZE', snoozeMinutes: 15 } });
                }
              }}
            />
            {slot.length === 1 ? (
              <HeroAction
                icon="skip-next-circle-outline"
                label={t('dose.skip')}
                onPress={() => onOpen(next, true)}
              />
            ) : null}
          </View>
        </View>
      ) : (
        <View style={styles.later}>
          <Icon name="bell-ring-outline" size={20} color={colors.onPrimary} />
          <Text variant="bodyMedium" style={{ color: colors.onPrimary, flex: 1 }}>
            {canAct ? t('home.notYet') : t('home.viewerNote')}
          </Text>
        </View>
      )}
    </View>
  );
}

function mealText(t: ReturnType<typeof useT>, d: Dose): string | null {
  if (d.mealRelation === 'AC') return t('dose.mealAC');
  if (d.mealRelation === 'PC') return t('dose.mealPC');
  if (d.mealRelation === 'WITH_MEAL') return t('dose.mealWith');
  return null;
}

/** A quiet action on the emerald hero: a frosted pill, white icon and label. */
function HeroAction({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} style={styles.heroAction}>
      <Icon name={icon} size={20} color={colors.onPrimary} />
      <Text variant="labelLarge" style={{ color: colors.onPrimary }} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

/** The round tick: tap once to mark a dose taken (the to-do pattern). 56dp touch, 40dp circle. */
function CheckButton({
  label,
  onPress,
  onDark,
}: {
  label: string;
  onPress: () => void;
  onDark?: boolean;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
        onPress();
      }}
      style={[styles.check, onDark ? styles.checkOnDark : styles.checkOnLight]}
    >
      <Icon name="check" size={22} color={onDark ? colors.onPrimary : colors.primary} />
    </PressableScale>
  );
}

// ---------------------------------------------------------------- tip

/**
 * One health tip a day, high on the page instead of a carousel at the bottom: short, with "another
 * tip" for the curious. General advice only, never a dose.
 */
export function TipCard({ now }: { now: number }) {
  const t = useT();
  const lang = useLang();
  const p = dhakaParts(now);
  // The same tip all day, a new one tomorrow.
  const daily = Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000) % TIPS.length;
  const [offset, setOffset] = useState(0);
  const index = (daily + offset) % TIPS.length;
  const tip = TIPS[index]!;
  return (
    <View style={styles.tip}>
      <View style={styles.tipHead}>
        <View style={styles.tipIcon}>
          <Icon name="lightbulb-on-outline" size={22} color="onTintSun" />
        </View>
        <Text variant="titleMedium" style={{ flex: 1, color: colors.onTintSun }}>
          {t('tips.today')}
        </Text>
        <Text variant="labelSmall" style={{ color: colors.onTintSun }}>
          {t('tips.position', { n: toBn(index + 1), total: toBn(TIPS.length) })}
        </Text>
      </View>
      <Text variant="bodyLarge" style={{ color: colors.onTintSun }}>
        {lang === 'en' ? tip.textEn : tip.text}
      </Text>
      <PressableScale
        accessibilityRole="button"
        onPress={() => setOffset((o) => o + 1)}
        style={styles.tipNext}
      >
        <Text variant="labelLarge" style={{ color: colors.onTintSun }}>
          {t('tips.next')}
        </Text>
        <Icon name="arrow-right" size={18} color="onTintSun" />
      </PressableScale>
    </View>
  );
}

// ---------------------------------------------------------------- timeline

/**
 * Today as a list to tick off: time, a line joining the doses, the medicine, and a round tick to
 * mark it taken. A row opens the full card (snooze, skip). Answered doses show how they went.
 */
export function TodayTimeline({
  doses,
  now,
  canAct,
  act,
  onOpen,
}: {
  doses: Dose[];
  now: number;
  canAct: boolean;
  act: ReturnType<typeof useDoseAction>;
  onOpen: (dose: Dose) => void;
}) {
  const t = useT();
  return (
    <Card style={{ paddingVertical: 8, gap: 0 }}>
      {doses.map((d, i) => {
        const names = medicineNames(d.medicine, d.medicineBn);
        const taken = isTaken(d);
        const late = d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now;
        const color = taken
          ? colors.taken
          : d.status === 'MISSED' || late
            ? colors.snooze
            : d.status === 'SKIPPED'
              ? colors.outline
              : colors.outlineVariant;
        return (
          <PressableScale
            key={d.id}
            accessibilityRole="button"
            accessibilityLabel={`${formatTimeBn(d.dueAt)}, ${names.primary}`}
            onPress={() => onOpen(d)}
            style={styles.row}
          >
            <Text
              variant="monoSmall"
              style={[styles.rowTime, { color: late ? colors.snooze : colors.onSurfaceVariant }]}
            >
              {formatTimeBn(d.dueAt)}
            </Text>
            <View style={styles.rail}>
              <View style={[styles.railLine, i === 0 && { top: '50%' }]} />
              <View
                style={[
                  styles.railLine,
                  { bottom: 0, top: '50%' },
                  i === doses.length - 1 && { opacity: 0 },
                ]}
              />
              <View style={[styles.railDot, { backgroundColor: color }]} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text
                variant="titleMedium"
                numberOfLines={1}
                style={
                  taken || d.status === 'SKIPPED'
                    ? { color: colors.onSurfaceVariant, textDecorationLine: 'line-through' }
                    : undefined
                }
              >
                {names.primary}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {[bucketWord(bucketOfInstant(d.dueAt)), statusText(t, d, late)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {taken ? (
              <Icon name="check-circle" size={30} color="taken" />
            ) : d.status === 'SKIPPED' ? (
              <Icon name="minus-circle-outline" size={28} color="outline" />
            ) : d.status === 'MISSED' ? (
              <Icon name="alert-circle-outline" size={28} color="snooze" />
            ) : canAct && canAnswer(d, now) ? (
              <CheckButton
                label={t('home.tapToTake', { name: names.primary })}
                onPress={() => act.mutate({ dose: d, body: { action: 'TAKEN' } })}
              />
            ) : (
              <Icon name="clock-outline" size={26} color="outline" />
            )}
          </PressableScale>
        );
      })}
    </Card>
  );
}

function statusText(t: ReturnType<typeof useT>, d: Dose, late: boolean): string | null {
  if (d.status === 'TAKEN') return t('dose.taken');
  if (d.status === 'TAKEN_LATE') return t('dose.takenLate');
  if (d.status === 'SKIPPED') return t('dose.skipped');
  if (d.status === 'MISSED') return t('dose.missed');
  if (d.status === 'SNOOZED') return t('dose.snoozed');
  return late ? t('home.overdue') : null;
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.primary,
    borderRadius: radius.xl,
    padding: 18,
    gap: 14,
    overflow: 'hidden',
    ...elevation.card,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  whenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
    flexShrink: 1,
  },
  medRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH,
    padding: 10,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  medIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: MIN_TOUCH - 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 12,
  },
  later: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  done: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.takenSoft },
  doneIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  checkOnLight: { borderColor: colors.primary, backgroundColor: colors.tintMint },
  checkOnDark: { borderColor: colors.onPrimary, backgroundColor: 'rgba(255,255,255,0.12)' },
  tip: { backgroundColor: colors.tintSun, borderRadius: radius.lg, padding: 16, gap: 10 },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipNext: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH + 8 },
  rowTime: { width: 74 },
  rail: { width: 16, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  railLine: {
    position: 'absolute',
    top: 0,
    bottom: '50%',
    width: 2,
    backgroundColor: colors.outlineVariant,
  },
  railDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.surfaceContainerLowest,
  },
});
