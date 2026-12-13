import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { useDraft } from '../store/draft';
import { colors, type TintName } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
import { BottomSheet } from './BottomSheet';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Misc';
import { PressableScale } from './Motion';
import { Text } from './Text';

/** Opens the medicine form empty, to type medicines in without a prescription. */
export function typeMedicinesIn(how: 'push' | 'replace' = 'push'): void {
  useDraft.getState().startManual();
  if (how === 'replace') router.replace('/confirm');
  else router.push('/confirm');
}

/** The two ways to add medicines: scan a prescription, or type them in. */
export function AddMedicineSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const go = (open: () => void) => {
    onClose();
    open();
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} title={t('addMedicine.title')}>
      <Option
        icon="line-scan"
        tint="sky"
        title={t('addMedicine.scan')}
        sub={t('addMedicine.scanSub')}
        onPress={() => go(() => router.push('/scan'))}
      />
      <Option
        icon="pencil-outline"
        tint="mint"
        title={t('addMedicine.type')}
        sub={t('addMedicine.typeSub')}
        onPress={() => go(() => typeMedicinesIn())}
      />
    </BottomSheet>
  );
}

function Option({
  icon,
  tint,
  title,
  sub,
  onPress,
}: {
  icon: IconName;
  tint: TintName;
  title: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      onPress={onPress}
      style={styles.option}
    >
      <IconTile icon={icon} tint={tint} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleMedium">{title}</Text>
        <Text variant="caption">{sub}</Text>
      </View>
      <Icon name="chevron-right" size={22} color="outline" />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: MIN_TOUCH + 12,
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
