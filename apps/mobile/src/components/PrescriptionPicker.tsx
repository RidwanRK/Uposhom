import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AttachablePrescription } from '@uposhom/shared';
import { tCount, useT } from '../i18n';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
import { formatShortDateBn } from '../utils/dates';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Icon } from './Icon';
import { IconTile } from './Misc';
import { PressableScale } from './Motion';
import { PrescriptionDetails } from './PrescriptionDetails';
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
          <PrescriptionDetails id={viewing.id} title={title(viewing)} />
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
});
