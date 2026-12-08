import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { getTimeShift, onTimeShift, realNow, setTimeShift, timeShiftEnabled } from './timeShift';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Jump straight to an hour of today: the moments worth checking on Home. */
const PRESETS: [label: string, h: number, m: number][] = [
  ['Dawn 6:00', 6, 0],
  ['Morning 8:00', 8, 0],
  ['Noon 12:30', 12, 30],
  ['Sunset 17:30', 17, 30],
  ['Night 20:15', 20, 15],
  ['Late 23:30', 23, 30],
];

const STEPS: [label: string, ms: number][] = [
  ['−1 day', -DAY],
  ['−1 h', -HOUR],
  ['−15 m', -15 * MIN],
  ['+15 m', 15 * MIN],
  ['+1 h', HOUR],
  ['+1 day', DAY],
];

function fmtTime(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function fmtOffset(ms: number): string {
  if (ms === 0) return 'real time';
  const sign = ms > 0 ? '+' : '−';
  let rest = Math.round(Math.abs(ms) / MIN);
  const d = Math.floor(rest / 1440);
  rest -= d * 1440;
  const h = Math.floor(rest / 60);
  const m = rest - h * 60;
  return `${sign}${[d ? `${d}d` : '', h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0m'}`;
}

/**
 * Mock builds only: a small floating clock (bottom left) for time-shift mode. Tap it to move the
 * app's clock by steps or to a preset hour, or back to real time. Every query refetches on a change,
 * so the screens and the mock API agree at once. "Hide" puts it away until the next launch.
 */
export function TimeShiftPanel() {
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(getTimeShift);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => onTimeShift(() => setOffset(getTimeShift())), []);
  // Keep the pill's minutes current.
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  if (!timeShiftEnabled || hidden) return null;

  const apply = (next: number) => {
    setTimeShift(next);
    void queryClient.invalidateQueries();
  };
  const toHour = (h: number, m: number) => {
    const target = new Date(Date.now());
    target.setHours(h, m, 0, 0);
    apply(target.getTime() - realNow());
  };
  const now = Date.now();
  const shifted = offset !== 0;

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      {open ? (
        <View style={styles.panel}>
          <View style={styles.head}>
            <Icon name="clock-fast" size={20} color="primary" />
            <View style={{ flex: 1 }}>
              <Text variant="titleMedium">Mock clock</Text>
              <Text variant="caption">
                {new Date(now).toDateString()} · {fmtTime(now)} ({fmtOffset(offset)})
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close mock clock"
              onPress={() => setOpen(false)}
              hitSlop={10}
            >
              <Icon name="close" size={22} color="onSurfaceVariant" />
            </Pressable>
          </View>

          <View style={styles.grid}>
            {STEPS.map(([label, ms]) => (
              <Chip key={label} label={label} onPress={() => apply(offset + ms)} />
            ))}
          </View>
          <View style={styles.grid}>
            {PRESETS.map(([label, h, m]) => (
              <Chip key={label} label={label} tone="sky" onPress={() => toHour(h, m)} />
            ))}
          </View>

          <View style={styles.row}>
            <Chip
              label="Reset to real time"
              tone="mint"
              disabled={!shifted}
              onPress={() => apply(0)}
            />
            <Chip label="Hide" onPress={() => setHidden(true)} />
          </View>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Mock clock ${fmtTime(now)}, ${fmtOffset(offset)}`}
        onPress={() => setOpen((o) => !o)}
        style={[styles.pill, shifted && styles.pillShifted]}
      >
        <Icon name="clock-fast" size={16} color={shifted ? colors.onSnooze : colors.onPrimary} />
        <Text variant="labelSmall" style={{ color: shifted ? colors.onSnooze : colors.onPrimary }}>
          {fmtTime(now)}
          {shifted ? ` · ${fmtOffset(offset)}` : ''}
        </Text>
      </Pressable>
    </View>
  );
}

function Chip({
  label,
  onPress,
  tone,
  disabled,
}: {
  label: string;
  onPress: () => void;
  tone?: 'sky' | 'mint';
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        tone === 'sky' && { backgroundColor: colors.tintSky },
        tone === 'mint' && { backgroundColor: colors.tintMint },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text variant="labelSmall" style={{ color: colors.onSurface }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 12, bottom: 108, alignItems: 'flex-start', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(24,29,27,0.78)',
  },
  pillShifted: { backgroundColor: colors.snooze },
  panel: {
    width: 300,
    padding: 12,
    gap: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceContainerHigh,
  },
});
