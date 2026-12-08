import { ABS } from '../theme/spacing';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { DOSE_ACTABLE_BEFORE_MINUTES, doseOpensAt, type Dose } from '@uposhom/shared';
import { useLang, useT } from '../i18n';
import { colors, type TintName } from '../theme/colors';
import { BORDER_WIDTH, MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { formAndStrengthBn, medicineNames } from '../utils/drug';
import { toBn, type Bucket } from '../utils/bangla';
import { bucketOfInstant, formatTimeBn } from '../utils/dates';
import { Button } from './Button';
import { Badge } from './Chip';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Misc';
import { usePop } from './Motion';
import { Text } from './Text';
import { Divider } from './ui/divider';

interface Props {
  dose: Dose;
  /** Viewers can look but not act (profile role). */
  canAct: boolean;
  overdue: boolean;
  /**
   * The current time. Given, a dose further than DOSE_ACTABLE_BEFORE_MINUTES away shows its buttons
   * locked with the time they open (the API refuses an earlier answer anyway).
   */
  now?: number;
  onTaken: () => void;
  onSnooze: () => void;
  onSkip: () => void;
}

const DONE = new Set<Dose['status']>(['TAKEN', 'TAKEN_LATE', 'SKIPPED', 'MISSED']);

export function DoseCard({ dose, canAct, overdue, now, onTaken, onSnooze, onSkip }: Props) {
  const t = useT();
  const lang = useLang();
  const done = DONE.has(dose.status);
  const opensAt = doseOpensAt(dose.dueAt);
  const locked = canAct && !done && now != null && now < opensAt;
  const swipeEnabled = canAct && !done && !locked;

  const tx = useSharedValue(0);
  const width = useSharedValue(1);
  const shake = useSharedValue(0);
  const shook = useRef(false);

  // Missed Dose Warning: gentle 2-cycle shake (+/-8dp over 300ms) and a double pulse (design.md section 7).
  useEffect(() => {
    if (!overdue || shook.current) return;
    shook.current = true;
    void (async () => {
      const reduce = await AccessibilityInfo.isReduceMotionEnabled();
      if (!reduce)
        shake.value = withSequence(
          withRepeat(withTiming(8, { duration: 37 }), 8, true),
          withTiming(0, { duration: 20 }),
        );
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setTimeout(
          () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
          180,
        );
      } catch {
        // haptics are best effort
      }
    })();
  }, [overdue, shake]);

  const confirm = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onTaken();
    tx.value = withTiming(0, { duration: 250 });
  };

  const pan = usePanGesture({
    enabled: swipeEnabled,
    activeOffsetX: 14,
    failOffsetY: [-14, 14],
    onUpdate: (e) => {
      'worklet';
      tx.value = Math.max(0, e.translationX);
    },
    onDeactivate: () => {
      'worklet';
      if (tx.value > width.value * 0.5) {
        tx.value = withTiming(width.value, { duration: 140 }, (finished) => {
          if (finished) scheduleOnRN(confirm);
        });
      } else {
        tx.value = withSpring(0, { damping: 14, stiffness: 150 });
      }
    },
  });

  const fg = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value + shake.value }] }));
  const bg = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      tx.value,
      [0, width.value * 0.5],
      [colors.takenSoft, colors.taken],
    ),
    opacity: interpolate(tx.value, [0, 12], [0, 1], Extrapolation.CLAMP),
  }));

  const names = medicineNames(dose.medicine, dose.medicineBn);
  const name = names.primary;
  const mealLabel =
    dose.mealRelation === 'AC'
      ? t('dose.mealAC')
      : dose.mealRelation === 'PC'
        ? t('dose.mealPC')
        : dose.mealRelation === 'WITH_MEAL'
          ? t('dose.mealWith')
          : // The server's instructions text is Bangla; English shows the plain label instead.
            lang === 'bn'
            ? dose.instructions
            : t('dose.mealNone');
  const badge = formAndStrengthBn(dose.form, dose.strength ?? dose.medicine.replace(/^[^\d]*/, ''));
  const taken = dose.status === 'TAKEN' || dose.status === 'TAKEN_LATE';
  const borderColor = overdue
    ? colors.snooze
    : taken
      ? 'rgba(0,108,75,0.3)'
      : colors.outlineVariant;
  const tint: TintName = taken
    ? 'mint'
    : overdue
      ? 'peach'
      : BUCKET_TINT[bucketOfInstant(dose.dueAt)];

  return (
    <View style={{ gap: 8 }}>
      <View
        onLayout={(e) => {
          width.value = e.nativeEvent.layout.width;
        }}
        accessible
        accessibilityLabel={`${formatTimeBn(dose.dueAt)}, ${name}`}
        accessibilityActions={
          swipeEnabled ? [{ name: 'activate', label: t('dose.swipeToTake') }] : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'activate') confirm();
        }}
      >
        <Animated.View style={[styles.revealed, bg]}>
          <Icon name="check-bold" size={36} color="onPrimary" />
          <Text variant="titleMedium" style={{ color: colors.onPrimary }}>
            {t('dose.swipeToTake')}
          </Text>
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              styles.card,
              taken && styles.cardTaken,
              { borderColor, borderWidth: overdue ? 2 : BORDER_WIDTH },
              fg,
            ]}
          >
            <View style={styles.topRow}>
              <IconTile icon={formIcon(dose.form)} tint={tint} size={48} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleLarge">{name}</Text>
                {names.secondary ? <Text variant="bodyMedium">({names.secondary})</Text> : null}
                {badge ? <Text variant="bodyMedium">{badge}</Text> : null}
              </View>
              <TimePill dueAt={dose.dueAt} taken={taken} overdue={overdue} />
            </View>

            <Divider />

            <View style={styles.chips}>
              {mealLabel ? (
                <View style={styles.mealChip}>
                  <Icon name="silverware-fork-knife" size={16} color="onSurfaceVariant" />
                  <Text variant="bodyMedium" color="onSurface">
                    {mealLabel}
                  </Text>
                </View>
              ) : null}
              <StatusPill dose={dose} overdue={overdue} />
              {dose.isCritical ? (
                <Badge tone="amber" icon="alert-circle" label={t('dose.criticalBadge')} />
              ) : null}
            </View>

            {swipeEnabled ? (
              <View style={styles.hint}>
                <Icon name="gesture-swipe-right" size={20} color="primary" />
                <Text variant="caption" color="primary" style={{ fontWeight: '600' }}>
                  {t('home.swipeHint')}
                </Text>
              </View>
            ) : null}
          </Animated.View>
        </GestureDetector>
      </View>

      {swipeEnabled ? (
        <View style={{ gap: 8 }}>
          {/* One clear tap marks the dose; the swipe is a shortcut, not the only way. */}
          <Button
            label={t('dose.markTaken')}
            variant="success"
            size="lg"
            icon="check-bold"
            onPress={confirm}
          />
          <View style={styles.actions}>
            {/* Snooze has the longer label; Skip is short, so it takes less of the row. */}
            <View style={{ flex: 3 }}>
              <Button
                label={t('dose.snooze')}
                variant="secondary"
                icon="alarm-snooze"
                onPress={onSnooze}
              />
            </View>
            <View style={{ flex: 2 }}>
              <Button
                label={t('dose.skip')}
                variant="ghost"
                icon="skip-next-circle-outline"
                onPress={onSkip}
              />
            </View>
          </View>
        </View>
      ) : locked ? (
        <View style={styles.locked} accessibilityLiveRegion="polite">
          <Icon name="lock-clock" size={24} color="onSurfaceVariant" />
          <Text variant="bodyMedium" color="onSurface" style={{ flex: 1 }}>
            {t('dose.opensAt', {
              time: formatTimeBn(opensAt),
              min: toBn(DOSE_ACTABLE_BEFORE_MINUTES),
            })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Morning sun, noon peach, afternoon sky, night lilac: the tint tells the time of day at a glance. */
export const BUCKET_TINT: Record<Bucket, TintName> = {
  morning: 'sun',
  noon: 'peach',
  evening: 'sky',
  night: 'lilac',
};

export const BUCKET_ICON: Record<Bucket, IconName> = {
  morning: 'weather-sunset-up',
  noon: 'white-balance-sunny',
  evening: 'weather-sunset',
  night: 'weather-night',
};

export function formIcon(form: string | undefined): IconName {
  const f = (form ?? '').toLowerCase();
  if (f.includes('syrup') || f.includes('suspension')) return 'bottle-tonic-plus-outline';
  if (f.includes('inject')) return 'needle';
  if (f.includes('drop')) return 'eyedropper';
  if (f.includes('inhaler')) return 'lungs';
  return 'pill';
}

/**
 * The dose's time in a mono pill at the top right: amber while it waits, then it morphs to the taken
 * pill with a checkmark pop (design.md "Morphing Status Pills").
 */
function TimePill({ dueAt, taken, overdue }: { dueAt: string; taken: boolean; overdue: boolean }) {
  const pop = usePop(taken);
  const c = taken
    ? { bg: colors.takenSoft, fg: colors.onTakenSoft }
    : overdue
      ? { bg: colors.snoozeSoft, fg: colors.onSnoozeSoft }
      : { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant };
  return (
    <Animated.View style={[styles.time, { backgroundColor: c.bg }, pop]}>
      {taken ? <Icon name="check-circle" size={16} color={c.fg} /> : null}
      <Text variant="monoSmall" style={{ color: c.fg }}>
        {formatTimeBn(dueAt)}
      </Text>
    </Animated.View>
  );
}

function StatusPill({ dose, overdue }: { dose: Dose; overdue: boolean }) {
  const t = useT();
  switch (dose.status) {
    case 'TAKEN':
      return <Badge tone="green" icon="check-circle" label={t('dose.taken')} />;
    case 'TAKEN_LATE':
      return <Badge tone="green" icon="check-circle" label={t('dose.takenLate')} />;
    case 'SKIPPED':
      return <Badge tone="gray" icon="skip-next" label={t('dose.skipped')} />;
    case 'MISSED':
      return <Badge tone="amber" icon="alert" label={t('dose.missed')} />;
    case 'SNOOZED':
      return <Badge tone="amber" icon="alarm-snooze" label={t('dose.snoozed')} />;
    default:
      return overdue ? <Badge tone="amber" icon="alert" label={t('home.overdue')} /> : null;
  }
}

const styles = StyleSheet.create({
  revealed: {
    ...ABS,
    borderRadius: radius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 20,
  },
  card: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: 16,
    gap: 12,
    minHeight: MIN_TOUCH * 2,
    ...elevation.card,
  },
  // taken-soft at 60% (redesign home: bg-taken-soft/60), resting flat once done.
  cardTaken: { backgroundColor: '#E7FBF2', elevation: 0, shadowOpacity: 0 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  time: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  mealChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: 8 },
  locked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceContainerHigh,
  },
});
