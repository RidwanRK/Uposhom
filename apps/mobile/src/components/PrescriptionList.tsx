import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { PrescriptionMedicine, PrescriptionSummary, Profile } from '@uposhom/shared';
import { canActOn, useNow, usePrescriptions, useSetPrescriptionActive } from '../hooks/queries';
import { useGuide } from '../hooks/useGuide';
import { useLang, useT } from '../i18n';
import { colors } from '../theme/colors';
import { toBn } from '../utils/bangla';
import { dhakaDateKey, formatShortDateBn } from '../utils/dates';
import { takenWhen } from '../utils/doseTimes';
import { errorMessage } from '../utils/errors';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Badge } from './Chip';
import { EmptyState, ErrorState, IconTile, Loading } from './Misc';
import { Switch56 } from './Switch56';
import { Text } from './Text';
import { useNotify } from './Toast';
import { TourTarget } from './TourTarget';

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
  onAdd,
}: {
  profile: Profile | undefined;
  readOnly: boolean;
  /** The empty list's button: scan a prescription or type medicines in. */
  onAdd: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const notify = useNotify();
  const today = dhakaDateKey(useNow());
  const { data, isLoading, isError, error, refetch } = usePrescriptions(profile?.id);
  const change = useSetPrescriptionActive(profile?.id);
  // Asked before switching off: it silences the reminders.
  const [asking, setAsking] = useState<PrescriptionSummary | null>(null);
  const [open, setOpen] = useState(false);
  const canSwitch = !readOnly && canActOn(profile);
  useGuide('rx', !!data?.prescriptions.length);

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
      takenWhen(t, m),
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
        {...(readOnly ? {} : { actionLabel: t('addMedicine.title'), onAction: onAdd })}
      />
    );

  return (
    <View style={{ gap: 12 }}>
      {canSwitch ? <Text variant="bodyMedium">{t('rx.listHint')}</Text> : null}
      {list.map((p, nth) => {
        // While the request runs the switch already shows where it is going.
        const active =
          change.isPending && change.variables.id === p.id ? change.variables.active : p.active;
        const overview = p.summary
          ? lang === 'en'
            ? p.summary.overviewEn
            : p.summary.overviewBn
          : null;
        return (
          <Card key={p.id} style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconTile icon="file-document-outline" tint={active ? 'mint' : 'peach'} size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleMedium">
                  {p.clinicalNotes?.doctorName || formatShortDateBn(p.confirmedAt)}
                </Text>
                {p.clinicalNotes?.doctorName ? (
                  <Text variant="caption">{formatShortDateBn(p.confirmedAt)}</Text>
                ) : null}
              </View>
              {!active ? (
                <Badge tone="gray" icon="bell-off-outline" label={t('rx.off')} />
              ) : finished(p, today) ? (
                <Badge tone="gray" label={t('rx.finished')} />
              ) : (
                <Badge tone="green" icon="check-circle-outline" label={t('rx.current')} />
              )}
            </View>
            {overview ? (
              <View
                style={{
                  backgroundColor: colors.tintMint,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 10,
                  gap: 4,
                }}
              >
                <Text variant="bodyMedium" color="onSurface" numberOfLines={2}>
                  {overview}
                </Text>
                {p.clinicalNotes?.followUp ? (
                  <Text variant="caption" style={{ color: colors.primary }}>
                    {t('rx.summaryFollowUp')}: {p.clinicalNotes.followUp}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {p.items.map((m, i) => (
              <View key={`${p.id}:${i}`} style={{ gap: 2, opacity: active ? 1 : 0.6 }}>
                <Text variant="bodyLarge">
                  {[m.brandName, m.strength].filter(Boolean).join(' ')}
                </Text>
                <Text variant="caption">{details(m)}</Text>
              </View>
            ))}
            <TourTarget id="rx.open" when={nth === 0}>
              <Button
                label={t('rx.viewSummary')}
                variant="tonal"
                icon="text-box-check-outline"
                onPress={() => router.push(`/prescription/${p.id}`)}
              />
            </TourTarget>
            {canSwitch ? (
              <TourTarget id="rx.active" when={nth === 0}>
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
              </TourTarget>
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
