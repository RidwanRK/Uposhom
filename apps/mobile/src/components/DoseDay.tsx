import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { doseOpensAt, type Dose } from '@uposhom/shared';
import type { useDoseAction } from '../hooks/queries';
import { useTakeDose } from '../hooks/useTakeDose';
import { useT } from '../i18n';
import { colors, tints } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { bucketWord, toBn, type Bucket } from '../utils/bangla';
import { bucketOfInstant, formatTimeBn } from '../utils/dates';
import { medicineNames } from '../utils/drug';
import { mealLabel } from '../utils/meal';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Badge } from './Chip';
import { BUCKET_ICON, BUCKET_TINT, DoseCard, formIcon } from './DoseCard';
import { Icon } from './Icon';
import { IconTile } from './Misc';
import { PressableScale } from './Motion';
import { PillButton } from './PillButton';
import { Text } from './Text';
import { TourTarget } from './TourTarget';

export const BUCKETS: Bucket[] = ['morning', 'noon', 'evening', 'night'];
export const PENDING = new Set<Dose['status']>(['SCHEDULED', 'SNOOZED']);
export const isTaken = (d: Dose) => d.status === 'TAKEN' || d.status === 'TAKEN_LATE';
/** Still to answer, and open for an answer now (from 30 minutes before it is due). */
export const answerable = (d: Dose, now: number) =>
  PENDING.has(d.status) && now >= doseOpensAt(d.dueAt);

/** One day's doses by time of day, in time order, leaving out the empty parts of the day. */
export function groupByBucket(doses: Dose[]): { bucket: Bucket; items: Dose[] }[] {
  const sorted = [...doses].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return BUCKETS.map((bucket) => ({
    bucket,
    items: sorted.filter((d) => bucketOfInstant(d.dueAt) === bucket),
  })).filter((g) => g.items.length > 0);
}

/**
 * A day's medicines as a plain list, one card per part of the day: a row says what and when, with a
 * small "I took it" at its end while it can be answered (and Undo right after). A tap on the row
 * opens the dose in a sheet for snooze and skip. `canAct` false is read only: a viewer, or a day
 * that is not today.
 */
export function DoseList({
  doses,
  canAct,
  now,
  act,
}: {
  doses: Dose[];
  canAct: boolean;
  now: number;
  act: ReturnType<typeof useDoseAction>;
}) {
  const t = useT();
  const { take, undo, canUndo } = useTakeDose(act);
  const [openId, setOpenId] = useState<string | null>(null);
  const groups = groupByBucket(doses);
  // The button guide shows one row: the first that has its "I took it" button.
  const guideId = canAct
    ? groups.flatMap((g) => g.items).find((d) => answerable(d, now))?.id
    : undefined;

  return (
    <View style={{ gap: 14 }}>
      {groups.map((g) => {
        const left = g.items.filter((d) => PENDING.has(d.status)).length;
        return (
          <View key={g.bucket} style={{ gap: 6 }}>
            <View style={styles.bucket}>
              <Icon
                name={BUCKET_ICON[g.bucket]}
                size={18}
                color={tints[BUCKET_TINT[g.bucket]].fg}
              />
              <Text variant="titleMedium" accessibilityRole="header" style={{ flex: 1 }}>
                {bucketWord(g.bucket)}
              </Text>
              {canAct ? (
                <Text variant="caption">
                  {left === 0 ? t('home.bucketDone') : t('home.bucketLeft', { n: toBn(left) })}
                </Text>
              ) : null}
            </View>
            <Card style={styles.card}>
              {g.items.map((d, i) => (
                <DoseRow
                  key={d.id}
                  dose={d}
                  now={now}
                  first={i === 0}
                  canAct={canAct}
                  guided={d.id === guideId}
                  onOpen={() => setOpenId(d.id)}
                  onTake={() => take(d)}
                  onUndo={canUndo(d.id) ? () => undo(d.id) : undefined}
                />
              ))}
            </Card>
          </View>
        );
      })}

      <DoseSheet
        dose={doses.find((d) => d.id === openId) ?? null}
        canAct={canAct}
        now={now}
        act={act}
        onClose={() => setOpenId(null)}
      />
    </View>
  );
}

/** One medicine in the day's list. */
function DoseRow({
  dose: d,
  now,
  first,
  canAct,
  guided,
  onOpen,
  onTake,
  onUndo,
}: {
  dose: Dose;
  now: number;
  first: boolean;
  canAct: boolean;
  /** The row the button guide points at. */
  guided: boolean;
  onOpen: () => void;
  onTake: () => void;
  /** Only in the seconds after "I took it", while it can still be taken back. */
  onUndo?: () => void;
}) {
  const t = useT();
  const { primary: name } = medicineNames(d.medicine, d.medicineBn);
  const taken = isTaken(d);
  const pending = PENDING.has(d.status);
  // Only a dose that can still be answered is late; another day's never is.
  const late = canAct && d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now;
  const state = late ? t('home.overdue') : d.status === 'SNOOZED' ? t('dose.snoozed') : null;
  const when = formatTimeBn(d.dueAt);
  const details = [
    // The name often carries the strength already ("Napa Extra 500mg+65mg").
    d.strength && !name.includes(d.strength) ? d.strength : null,
    mealLabel(t, d.mealRelation),
    d.isCritical ? t('dose.critical') : null,
  ].filter(Boolean);

  return (
    <View style={[styles.row, !first && styles.divider]}>
      <TourTarget id="dose.row" when={guided} style={{ flex: 1 }}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={[name, when, state, taken ? t('dose.taken') : null, ...details]
            .filter(Boolean)
            .join(', ')}
          accessibilityHint={canAct && pending ? t('schedule.rowHint') : undefined}
          onPress={onOpen}
          style={styles.info}
        >
          <IconTile icon={formIcon(d.form)} tint={taken ? 'mint' : 'sky'} size={36} />
          <View style={{ flex: 1 }}>
            <Text
              variant="titleMedium"
              numberOfLines={2}
              style={
                taken || d.status === 'SKIPPED' ? { color: colors.onSurfaceVariant } : undefined
              }
            >
              {name}
            </Text>
            <Text variant="caption" numberOfLines={2}>
              <Text variant="caption" style={late ? { color: colors.snooze } : undefined}>
                {[when, state].filter(Boolean).join(' · ')}
              </Text>
              {details.length ? ` · ${details.join(' · ')}` : ''}
            </Text>
          </View>
        </PressableScale>
      </TourTarget>

      {taken ? (
        <View style={styles.end} accessibilityLiveRegion="polite">
          {onUndo ? (
            <PillButton
              label={t('dose.undo')}
              icon="undo"
              tone="outline"
              accessibilityLabel={t('dose.undoA11y', { name })}
              onPress={onUndo}
            />
          ) : d.status === 'TAKEN_LATE' ? (
            <Text variant="labelSmall">{t('dose.takenLate')}</Text>
          ) : null}
          <Icon name="check-circle" size={22} color="taken" />
        </View>
      ) : d.status === 'SKIPPED' ? (
        <Badge tone="gray" label={t('dose.skipped')} />
      ) : d.status === 'MISSED' ? (
        <Badge tone="amber" label={t('dose.missed')} />
      ) : !canAct ? null : answerable(d, now) ? (
        <TourTarget id="dose.take" when={guided}>
          <PillButton
            label={t('dose.markTaken')}
            icon="check"
            accessibilityLabel={t('home.tapToTake', { name })}
            onPress={onTake}
          />
        </TourTarget>
      ) : (
        <Icon name="clock-outline" size={20} color="outline" />
      )}
    </View>
  );
}

/**
 * One dose in a sheet, from a tap on a compact row (the Schedule list, Home's arc): the full card
 * with Taken, Snooze and Skip, and the skip reasons in the same sheet. `dose` is the live one: the
 * sheet stays open after "I took it", showing Undo.
 */
export function DoseSheet({
  dose,
  canAct,
  now,
  act,
  onClose,
  skip = false,
}: {
  dose: Dose | null;
  canAct: boolean;
  now: number;
  act: ReturnType<typeof useDoseAction>;
  onClose: () => void;
  /** Open straight on the skip reasons (a Skip button outside the sheet was tapped). */
  skip?: boolean;
}) {
  const t = useT();
  const { take, undo, canUndo } = useTakeDose(act);
  const [skipping, setSkipping] = useState(skip);
  const doseId = dose?.id;
  useEffect(() => setSkipping(skip), [doseId, skip]);
  const close = () => {
    setSkipping(false);
    onClose();
  };
  const skipReasons = [
    t('dose.skipReasons.nausea'),
    t('dose.skipReasons.noMedicine'),
    t('dose.skipReasons.doctor'),
    t('dose.skipReasons.other'),
  ];
  return (
    <BottomSheet
      visible={!!dose}
      onClose={close}
      title={skipping ? t('dose.skipTitle') : formatTimeBn(dose?.dueAt ?? now)}
    >
      {!dose ? null : skipping ? (
        skipReasons.map((reason) => (
          <Button
            key={reason}
            label={reason}
            variant="secondary"
            onPress={() => {
              act.mutate({ dose, body: { action: 'SKIP', skipReason: reason } });
              close();
            }}
          />
        ))
      ) : (
        <DoseCard
          dose={dose}
          canAct={canAct}
          now={now}
          overdue={false}
          onTaken={() => take(dose)}
          onUndo={canUndo(dose.id) ? () => undo(dose.id) : undefined}
          onSnooze={() => {
            act.mutate({ dose, body: { action: 'SNOOZE', snoozeMinutes: 15 } });
            close();
          }}
          onSkip={() => setSkipping(true)}
        />
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  bucket: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  card: { paddingVertical: 2, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH },
  divider: { borderTopWidth: 1, borderTopColor: colors.surfaceContainerHigh },
  info: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: MIN_TOUCH,
    paddingVertical: 8,
  },
  end: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
