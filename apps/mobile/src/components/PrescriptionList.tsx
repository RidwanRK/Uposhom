import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { PrescriptionMedicine, PrescriptionSummary, Profile } from '@uposhom/shared';
import { canActOn, useNow, usePrescriptions, useSetPrescriptionActive } from '../hooks/queries';
import { useT } from '../i18n';
import { toBn } from '../utils/bangla';
import { dhakaDateKey, formatShortDateBn } from '../utils/dates';
import { errorMessage } from '../utils/errors';
import { mealLabel } from '../utils/meal';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Badge } from './Chip';
import { EmptyState, ErrorState, IconTile, Loading } from './Misc';
import { Switch56 } from './Switch56';
import { Text } from './Text';
import { useNotify } from './Toast';

/** Every course has run out (an as-needed medicine never does). */
const finished = (p: PrescriptionSummary, today: string) =>
  p.items.every((i) => !i.asNeeded && !!i.courseEndsOn && i.courseEndsOn < today);

/**
 * The profile's confirmed prescriptions with a switch on each: on means its medicines are current.
 * Switching one off (the doctor changed the medicines) is the server's doing; the app only asks.
 * A member's own phone and a viewer see the list without the switches.
 */
export function PrescriptionList({
  profile,
  readOnly,
}: {
  profile: Profile | undefined;
  readOnly: boolean;
}) {
  const t = useT();
  const notify = useNotify();
  const today = dhakaDateKey(useNow());
  const { data, isLoading, isError, error, refetch } = usePrescriptions(profile?.id);
  const change = useSetPrescriptionActive(profile?.id);
  // Asked before switching off: it silences the reminders.
  const [asking, setAsking] = useState<PrescriptionSummary | null>(null);
  const [open, setOpen] = useState(false);
  const canSwitch = !readOnly && canActOn(profile);

  const set = (p: PrescriptionSummary, active: boolean) =>
    change.mutate(
      { id: p.id, active },
      {
        onSuccess: () => notify(t(active ? 'rx.turnedOn' : 'rx.turnedOff')),
        onError: (e) => notify(errorMessage(e, t), 'error'),
      },
    );

  const details = (m: PrescriptionMedicine) =>
    [
      m.asNeeded ? t('rx.asNeeded') : toBn(m.pattern),
      mealLabel(t, m.mealRelation),
      m.durationDays ? t('rx.days', { n: toBn(m.durationDays) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  if (!profile || (isLoading && !data)) return <Loading label={t('common.loading')} />;
  if (isError && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const list = data?.prescriptions ?? [];
  if (list.length === 0)
    return (
      <EmptyState
        icon="file-document-outline"
        title={t('vault.emptyRx')}
        {...(readOnly
          ? {}
          : { actionLabel: t('vault.addScan'), onAction: () => router.push('/scan') })}
      />
    );

  return (
    <View style={{ gap: 12 }}>
      {canSwitch ? <Text variant="bodyMedium">{t('rx.listHint')}</Text> : null}
      {list.map((p) => {
        // While the request runs the switch already shows where it is going.
        const active =
          change.isPending && change.variables.id === p.id ? change.variables.active : p.active;
        return (
          <Card key={p.id} style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconTile icon="file-document-outline" tint={active ? 'mint' : 'peach'} size={44} />
              <Text variant="titleMedium" style={{ flex: 1 }}>
                {formatShortDateBn(p.confirmedAt)}
              </Text>
              {!active ? (
                <Badge tone="gray" icon="bell-off-outline" label={t('rx.off')} />
              ) : finished(p, today) ? (
                <Badge tone="gray" label={t('rx.finished')} />
              ) : (
                <Badge tone="green" icon="check-circle-outline" label={t('rx.current')} />
              )}
            </View>
            {p.items.map((m, i) => (
              <View key={`${p.id}:${i}`} style={{ gap: 2, opacity: active ? 1 : 0.6 }}>
                <Text variant="bodyLarge">
                  {[m.brandName, m.strength].filter(Boolean).join(' ')}
                </Text>
                <Text variant="caption">{details(m)}</Text>
              </View>
            ))}
            {canSwitch ? (
              <Switch56
                label={t('rx.switch')}
                value={active}
                disabled={change.isPending}
                onValueChange={(next) => {
                  if (next) return set(p, true);
                  setAsking(p);
                  setOpen(true);
                }}
              />
            ) : null}
          </Card>
        );
      })}

      <BottomSheet visible={open} onClose={() => setOpen(false)} title={t('rx.offTitle')}>
        <Text variant="bodyLarge">{t('rx.offBody')}</Text>
        <Button
          label={t('rx.offConfirm')}
          icon="bell-off-outline"
          variant="danger"
          onPress={() => {
            setOpen(false);
            if (asking) set(asking, false);
          }}
        />
      </BottomSheet>
    </View>
  );
}
