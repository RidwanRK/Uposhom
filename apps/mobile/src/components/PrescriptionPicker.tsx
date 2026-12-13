import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AttachablePrescription } from '@uposhom/shared';
import { usePrescription } from '../hooks/queries';
import { tCount, useT } from '../i18n';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
import { toBn } from '../utils/bangla';
import { formatShortDateBn } from '../utils/dates';
import { takenWhen } from '../utils/doseTimes';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Icon } from './Icon';
import { ErrorState, IconTile, Loading } from './Misc';
import { PressableScale } from './Motion';
import { Text } from './Text';

/**
 * Attaching a prescription to an order. The page shows one button, or the prescription chosen. The
 * button opens a list in a sheet; tapping one there shows what is in it, so it is checked before it
 * is attached.
 */
export function PrescriptionPicker({
  prescriptions,
  selectedId,
  onSelect,
}: {
  prescriptions: AttachablePrescription[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const selected = prescriptions.find((p) => p.id === selectedId);
  const viewing = prescriptions.find((p) => p.id === viewingId);
  const show = (id: string | null) => {
    setViewingId(id);
    setOpen(true);
  };
  const title = (p: AttachablePrescription) =>
    `${p.profileName} · ${formatShortDateBn(p.confirmedAt)}`;

  return (
    <Card style={{ gap: 10 }}>
      <Text variant="titleMedium">{t('order.prescription')}</Text>
      <Text variant="caption">{t('order.prescriptionHint')}</Text>
      {selected ? (
        <>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`${t('order.checkPrescription')}: ${title(selected)}`}
            onPress={() => show(selected.id)}
            style={[styles.row, { borderColor: colors.primary }]}
          >
            <Icon name="check-circle" size={24} color="primary" />
            <View style={{ flex: 1 }}>
              <Text variant="titleMedium">{title(selected)}</Text>
              <Text variant="caption">
                {tCount(t, 'order.prescriptionMedicines', selected.items.length)}
              </Text>
            </View>
            <Icon name="chevron-right" size={22} color="outline" />
          </PressableScale>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={t('order.changePrescription')}
              variant="ghost"
              fullWidth={false}
              onPress={() => show(null)}
            />
            <Button
              label={t('order.remove')}
              variant="ghost"
              fullWidth={false}
              onPress={() => onSelect(null)}
            />
          </View>
        </>
      ) : (
        <Button
          label={t('order.choosePrescription')}
          icon="paperclip"
          variant="secondary"
          onPress={() => show(null)}
        />
      )}

      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t(viewing ? 'order.checkPrescription' : 'order.choosePrescription')}
        footer={
          viewing ? (
            <>
              <Button
                label={t('order.attachThis')}
                icon="paperclip"
                size="lg"
                onPress={() => {
                  onSelect(viewing.id);
                  setOpen(false);
                }}
              />
              <Button
                label={t('order.backToList')}
                variant="ghost"
                onPress={() => setViewingId(null)}
              />
            </>
          ) : undefined
        }
      >
        {viewing ? (
          <Details prescription={viewing} title={title(viewing)} />
        ) : (
          prescriptions.map((p) => (
            <PressableScale
              key={p.id}
              accessibilityRole="button"
              accessibilityState={{ selected: p.id === selectedId }}
              accessibilityLabel={title(p)}
              onPress={() => setViewingId(p.id)}
              style={[styles.row, p.id === selectedId && { borderColor: colors.primary }]}
            >
              <IconTile icon="file-document-outline" tint="mint" size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleMedium">{title(p)}</Text>
                <Text variant="caption" numberOfLines={2}>
                  {p.items.map((i) => i.brandName).join(', ')}
                </Text>
              </View>
              <Icon
                name={p.id === selectedId ? 'check-circle' : 'chevron-right'}
                size={22}
                color={p.id === selectedId ? 'primary' : 'outline'}
              />
            </PressableScale>
          ))
        )}
      </BottomSheet>
    </Card>
  );
}

/** What is in one prescription: who wrote it and every medicine with how it is taken. */
function Details({ prescription, title }: { prescription: AttachablePrescription; title: string }) {
  const t = useT();
  const { data, isLoading, isError, error, refetch } = usePrescription(prescription.id);
  const notes = data?.clinicalNotes;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text variant="titleMedium">{title}</Text>
        {notes?.doctorName ? (
          <Text variant="bodyMedium">
            {[notes.doctorName, notes.specialty].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {notes?.diagnosis ? (
          <Text variant="caption">
            {t('rx.summaryDiagnosis')}: {notes.diagnosis}
          </Text>
        ) : null}
      </View>
      {isLoading ? <Loading label={t('common.loading')} /> : null}
      {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data?.items.map((m, i) => (
        <View key={i} style={styles.medicine}>
          <Text variant="bodyLarge" color="onSurface">
            {[m.brandName, m.strength].filter(Boolean).join(' ')}
          </Text>
          <Text variant="caption">
            {[takenWhen(t, m), m.durationDays ? t('rx.days', { n: toBn(m.durationDays) }) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
  },
  medicine: {
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLow,
  },
});
