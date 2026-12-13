import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { bucketWord, formatHHmmBn, pad2, toBn, type Bucket } from '../utils/bangla';
import { HOURS, bucketOfClock } from '../utils/doseTimes';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Chip } from './Chip';
import { Segmented } from './Segmented';
import { Text } from './Text';

const BUCKETS: Bucket[] = ['morning', 'noon', 'evening', 'night'];
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
/** Where each part of the day starts when it is chosen. */
const FIRST: Record<Bucket, number> = { morning: 8, noon: 13, evening: 17, night: 21 };

/**
 * Any time of day in three taps: the part of the day (so AM and PM can never be mixed up), the hour
 * and the minute. The chosen time is spelled out on top.
 */
export function TimePickerSheet({
  visible,
  value,
  title,
  onClose,
  onPick,
}: {
  visible: boolean;
  /** 'HH:mm' */
  value: string;
  title: string;
  onClose: () => void;
  onPick: (hhmm: string) => void;
}) {
  const t = useT();
  const [time, setTime] = useState(value);
  // Each opening starts from the dose's own time, not from what was left on screen last time.
  useEffect(() => {
    if (visible) setTime(value);
  }, [visible, value]);

  const hour = Number(time.slice(0, 2));
  const minute = Number(time.slice(3));
  const set = (h: number, m: number) => setTime(`${pad2(h)}:${pad2(m)}`);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          label={t('confirm.useTime', { time: formatHHmmBn(time) })}
          icon="check"
          size="lg"
          onPress={() => {
            onPick(time);
            onClose();
          }}
        />
      }
    >
      <Segmented
        compact
        value={bucketOfClock(time)}
        onChange={(b) => set(FIRST[b], minute)}
        options={BUCKETS.map((b) => ({ value: b, label: bucketWord(b) }))}
      />
      <View style={styles.block}>
        <Text variant="titleMedium">{t('confirm.hour')}</Text>
        <View style={styles.grid}>
          {HOURS[bucketOfClock(time)].map((h) => (
            <Chip
              key={h}
              label={toBn(h % 12 || 12)}
              selected={h === hour}
              onPress={() => set(h, minute)}
              style={styles.cell}
            />
          ))}
        </View>
      </View>
      <View style={styles.block}>
        <Text variant="titleMedium">{t('confirm.minute')}</Text>
        <View style={styles.grid}>
          {MINUTES.map((m) => (
            <Chip
              key={m}
              label={toBn(pad2(m))}
              selected={m === minute}
              onPress={() => set(hour, m)}
              style={styles.cell}
            />
          ))}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** Four to a row. */
  cell: { flexBasis: '22%', flexGrow: 1, paddingHorizontal: 0, minHeight: 48 },
});
