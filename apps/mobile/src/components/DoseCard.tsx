import { ABS } from '../theme/spacing';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, View } from 'react-native';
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
import type { Dose } from '@uposhom/shared';
import { useLang, useT } from '../i18n';
import { colors, type TintName, themedStyles } from '../theme/colors';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { formAndStrengthBn, medicineNames } from '../utils/drug';
import type { Bucket } from '../utils/bangla';
import { formatTimeBn } from '../utils/dates';
import { Button } from './Button';
import { Badge } from './Chip';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Misc';
import { Text } from './Text';
import { useTheme } from '../theme/useTheme';

interface Props {
  dose: Dose;
  /** Viewers can look but not act (profile role). */
  canAct: boolean;
  overdue: boolean;
  onTaken: () => void;
  onSnooze: () => void;
  onSkip: () => void;
}

const DONE = new Set<Dose['status']>(['TAKEN', 'TAKEN_LATE', 'SKIPPED', 'MISSED']);

export function DoseCard({ dose, canAct, overdue, onTaken, onSnooze, onSkip }: Props) {
  useTheme();
  const t = useT();
  const lang = useLang();
  const done = DONE.has(dose.status);
  const swipeEnabled = canAct && !done;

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
      [colors.surface, colors.taken],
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
  const borderColor = overdue ? colors.tertiary : colors.outlineSoft;
  const tint: TintName = taken ? 'mint' : overdue ? 'peach' : 'sky';
  // A dose already taken settles into a quiet olive card with a lime tick, so the lime feature
  // card and the doses still to take keep the attention.
  const ink = colors.onSurface;
  const inkSoft = colors.onSurfaceVariant;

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
          <Icon name="check-bold" size={36} color="onTaken" />
          <Text variant="titleMedium" style={{ color: colors.onTaken }}>
            {t('dose.swipeToTake')}
          </Text>
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              styles.card,
              taken
                ? { backgroundColor: colors.mintTint, borderColor: colors.primaryContainer }
                : { borderColor, borderWidth: overdue ? 2 : 1 },
              fg,
            ]}
          >
            <View style={styles.topRow}>
              {taken ? (
                <View style={[styles.doneDot]}>
                  <Icon name="check-bold" size={24} color="onPrimary" />
                </View>
              ) : (
                <IconTile icon={formIcon(dose.form)} tint={tint} size={52} />
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headlineSmall" style={{ color: ink }}>
                  {name}
                </Text>
                {names.secondary ? (
                  <Text variant="bodyMedium" style={{ color: inkSoft }}>
                    ({names.secondary})
                  </Text>
                ) : null}
                {badge ? (
                  <Text variant="bodyMedium" style={{ color: inkSoft }}>
                    {badge}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.chips}>
              <View style={styles.time}>
                <Icon name="clock-outline" size={18} color="onPrimaryContainer" />
                <Text variant="titleMedium" style={{ color: colors.onPrimaryContainer }}>
                  {formatTimeBn(dose.dueAt)}
                </Text>
              </View>
              {mealLabel ? (
                <View
                  style={[styles.mealChip, taken && { backgroundColor: 'rgba(20,26,10,0.12)' }]}
                >
                  <Icon name="silverware-fork-knife" size={16} color="onSurfaceVariant" />
                  <Text variant="bodyMedium" style={{ color: ink }}>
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
                <Icon name="gesture-swipe-right" size={20} color="accent" />
                <Text variant="caption" color="accent" style={{ fontWeight: '600' }}>
                  {t('home.swipeHint')}
                </Text>
              </View>
            ) : null}
          </Animated.View>
        </GestureDetector>
      </View>

      {swipeEnabled ? (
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
      ) : null}
    </View>
  );
}

/** The time of day is told by its icon; the tint stays in the one lime / neutral family. */
export const BUCKET_TINT: Record<Bucket, TintName> = {
  morning: 'sun',
  noon: 'mint',
  evening: 'sky',
  night: 'sky',
};

export const BUCKET_ICON: Record<Bucket, IconName> = {
  morning: 'weather-sunset-up',
  noon: 'white-balance-sunny',
  evening: 'weather-sunset',
  night: 'weather-night',
};

function formIcon(form: string | undefined): IconName {
  const f = (form ?? '').toLowerCase();
  if (f.includes('syrup') || f.includes('suspension')) return 'bottle-tonic-plus-outline';
  if (f.includes('inject')) return 'needle';
  if (f.includes('drop')) return 'eyedropper';
  if (f.includes('inhaler')) return 'lungs';
  return 'pill';
}

function StatusPill({ dose, overdue }: { dose: Dose; overdue: boolean }) {
  useTheme();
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

const styles = themedStyles(() => ({
  revealed: {
    ...ABS,
    borderRadius: radius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 20,
  },
  doneDot: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: 18,
    gap: 10,
    minHeight: MIN_TOUCH * 2,
    ...elevation.card,
  },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  divider: { height: 1, backgroundColor: colors.outlineSoft },
  time: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  mealChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceVariant,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: 8 },
}));
