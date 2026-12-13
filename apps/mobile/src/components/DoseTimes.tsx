import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { MealTimes } from '@uposhom/shared';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, radius } from '../theme/spacing';
import { formatHHmmBn, toBn } from '../utils/bangla';
import { doseTimes } from '../utils/doseTimes';
import { Icon } from './Icon';
import { PressableScale } from './Motion';
import { Text } from './Text';
import { TimePickerSheet } from './TimePickerSheet';

/**
 * The clock time of each dose of the day, for a medicine not related to food. They start at the
 * profile's meal times; tapping one opens the picker.
 */
export function DoseTimes({
  pattern,
  times,
  mealTimes,
  onChange,
}: {
  pattern: string;
  times: string[] | undefined;
  mealTimes: MealTimes | undefined;
  onChange: (times: string[]) => void;
}) {
  const t = useT();
  const [picking, setPicking] = useState(0);
  const [open, setOpen] = useState(false);
  const list = doseTimes(pattern, times, mealTimes);
  const label = (i: number) =>
    list.length > 1 ? t('confirm.timeOfDose', { n: toBn(i + 1) }) : t('confirm.timeOfOne');

  // SOS, or no pattern yet: there is nothing to time.
  if (list.length === 0) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="titleMedium">{t('confirm.times')}</Text>
      <Text variant="caption">{t('confirm.timesHint')}</Text>
      {list.map((time, i) => (
        <PressableScale
          key={i}
          accessibilityRole="button"
          accessibilityLabel={`${label(i)}: ${formatHHmmBn(time)}. ${t('confirm.changeTime')}`}
          onPress={() => {
            setPicking(i);
            setOpen(true);
          }}
          style={styles.row}
        >
          <Icon name="clock-outline" size={22} color="primary" />
          <Text variant="bodyMedium" style={{ flex: 1 }}>
            {label(i)}
          </Text>
          <Text variant="titleMedium" style={{ color: colors.primary }}>
            {formatHHmmBn(time)}
          </Text>
          <Icon name="pencil-outline" size={18} color="outline" />
        </PressableScale>
      ))}
      <TimePickerSheet
        visible={open}
        value={list[picking] ?? list[0]!}
        title={label(picking)}
        onClose={() => setOpen(false)}
        onPick={(time) => onChange(list.map((x, i) => (i === picking ? time : x)))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
  },
});
