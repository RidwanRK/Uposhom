import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import type { useDoseAction } from '../hooks/queries';
import { useT } from '../i18n';
import { bucketWord, toBn, type Bucket } from '../utils/bangla';
import { bucketOfInstant, formatTimeBn } from '../utils/dates';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Badge } from './Chip';
import { BUCKET_ICON, BUCKET_TINT, DoseCard } from './DoseCard';
import { IconTile } from './Misc';
import { Text } from './Text';

export const BUCKETS: Bucket[] = ['morning', 'noon', 'evening', 'night'];
export const PENDING = new Set<Dose['status']>(['SCHEDULED', 'SNOOZED']);
export const isTaken = (d: Dose) => d.status === 'TAKEN' || d.status === 'TAKEN_LATE';

/** One day's doses by time of day, in time order, leaving out the empty parts of the day. */
export function groupByBucket(doses: Dose[]): { bucket: Bucket; items: Dose[] }[] {
  const sorted = [...doses].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return BUCKETS.map((bucket) => ({
    bucket,
    items: sorted.filter((d) => bucketOfInstant(d.dueAt) === bucket),
  })).filter((g) => g.items.length > 0);
}

/**
 * Dose cards with Taken, Snooze and Skip, and the sheet asking why a dose is skipped. Grouped under
 * morning, noon, evening and night headers, or `flat` for a short list (Home's "due now").
 * `canAct` false shows the cards read only: a viewer, or a day that is not today.
 */
export function DoseList({
  doses,
  canAct,
  now,
  act,
  flat,
}: {
  doses: Dose[];
  canAct: boolean;
  now: number;
  act: ReturnType<typeof useDoseAction>;
  flat?: boolean;
}) {
  const t = useT();
  const [skipFor, setSkipFor] = useState<Dose | null>(null);
  const skipReasons = [
    t('dose.skipReasons.nausea'),
    t('dose.skipReasons.noMedicine'),
    t('dose.skipReasons.doctor'),
    t('dose.skipReasons.other'),
  ];

  const card = (d: Dose) => (
    <DoseCard
      key={d.id}
      dose={d}
      canAct={canAct}
      now={now}
      // Only a dose that can still be answered warns as overdue; another day's never shakes.
      overdue={canAct && d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now}
      onTaken={() => act.mutate({ dose: d, body: { action: 'TAKEN' } })}
      onSnooze={() => act.mutate({ dose: d, body: { action: 'SNOOZE', snoozeMinutes: 15 } })}
      onSkip={() => setSkipFor(d)}
    />
  );

  return (
    <>
      {flat ? (
        <View style={{ gap: 12 }}>{doses.map(card)}</View>
      ) : (
        <View style={{ gap: 16 }}>
          {groupByBucket(doses).map((g) => {
            const left = g.items.filter((d) => PENDING.has(d.status)).length;
            return (
              <View key={g.bucket} style={{ gap: 8 }}>
                <View style={styles.bucket}>
                  <IconTile icon={BUCKET_ICON[g.bucket]} tint={BUCKET_TINT[g.bucket]} size={32} />
                  <Text variant="titleMedium" accessibilityRole="header">
                    {bucketWord(g.bucket)}
                  </Text>
                  {canAct ? (
                    <Badge
                      tone={left === 0 ? 'green' : 'amber'}
                      label={
                        left === 0 ? t('home.bucketDone') : t('home.bucketLeft', { n: toBn(left) })
                      }
                    />
                  ) : null}
                </View>
                {g.items.map(card)}
              </View>
            );
          })}
        </View>
      )}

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
    </>
  );
}

/**
 * One dose in a sheet, from a tap on a compact row (Home's timeline): the full card with Taken,
 * Snooze and Skip, and the skip reasons in the same sheet.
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
  const [skipping, setSkipping] = useState(skip);
  useEffect(() => setSkipping(skip), [dose, skip]);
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
          onTaken={() => {
            act.mutate({ dose, body: { action: 'TAKEN' } });
            close();
          }}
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
  bucket: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
