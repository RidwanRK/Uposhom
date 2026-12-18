import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Dose } from '@uposhom/shared';
import type { TourTargetId } from '../data/guides';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { formatClockBn, toBn } from '../utils/bangla';
import { formatTimeBn } from '../utils/dates';
import { typeMedicinesIn } from './AddMedicineSheet';
import { Button } from './Button';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Misc';
import { PressableScale } from './Motion';
import { Text } from './Text';
import { TourTarget } from './TourTarget';

/** The two ways to add a medicine: scan (or pick a photo of) a prescription, or type it in. */
function AddMedicineActions() {
  const t = useT();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <TourTarget id="home.scan" style={{ flex: 1 }}>
        <Button
          label={t('home.start.scan')}
          icon="line-scan"
          onPress={() => router.push('/scan')}
        />
      </TourTarget>
      <TourTarget id="home.type" style={{ flex: 1 }}>
        <Button
          label={t('home.start.type')}
          icon="pencil-outline"
          variant="secondary"
          onPress={() => typeMedicinesIn()}
        />
      </TourTarget>
    </View>
  );
}

interface Step {
  key: string;
  icon: IconName;
  title: string;
  hint?: string;
  done: boolean;
  /** A short button at the row's end (Fix, Add), for a step not done yet. */
  action?: { label: string; onPress: () => void; tour: TourTargetId };
  /** Content under the row (the add-medicine buttons). */
  children?: ReactNode;
}

function StepRow({ step, last }: { step: Step; last: boolean }) {
  const t = useT();
  return (
    <View style={[styles.step, !last && styles.stepDivider]}>
      <View style={styles.stepTop}>
        <View
          style={[styles.check, step.done ? styles.checkDone : styles.checkOpen]}
          accessible
          accessibilityLabel={step.done ? t('home.start.done') : t('home.start.notDone')}
        >
          {step.done ? (
            <Icon name="check" size={18} color="onPrimary" />
          ) : (
            <Icon name={step.icon} size={16} color="primary" />
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            variant="titleMedium"
            style={step.done ? { color: colors.onSurfaceVariant } : undefined}
          >
            {step.title}
          </Text>
          {step.hint && !step.done ? <Text variant="caption">{step.hint}</Text> : null}
        </View>
        {step.action && !step.done ? (
          <TourTarget id={step.action.tour}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${step.action.label}: ${step.title}`}
              onPress={step.action.onPress}
              style={styles.rowAction}
            >
              <Text variant="labelLarge" style={{ color: colors.primary }}>
                {step.action.label}
              </Text>
              <Icon name="chevron-right" size={18} color="primary" />
            </PressableScale>
          </TourTarget>
        ) : null}
      </View>
      {step.children && !step.done ? <View style={styles.stepBody}>{step.children}</View> : null}
    </View>
  );
}

/**
 * Home for someone with no medicines yet: the few steps that make the app useful, each driven by
 * what the app already knows (reminder health, the family circle), not a tour to swipe through.
 * Adding a medicine is the step this card exists for, so its buttons sit inside it.
 */
export function GettingStarted({
  remindersOk,
  familyCount,
  familyAtLimit,
  premium,
}: {
  /** From getReminderHealth; null while it is still being checked. */
  remindersOk: boolean | null;
  /** Profiles in the circle, the user's own included. */
  familyCount: number;
  /** A free circle that is full: adding someone goes to Premium first. */
  familyAtLimit: boolean;
  premium: boolean;
}) {
  const t = useT();
  const steps: Step[] = [
    { key: 'account', icon: 'account-check-outline', title: t('home.start.account'), done: true },
    {
      key: 'medicine',
      icon: 'pill',
      title: t('home.start.medicine'),
      hint: t('home.start.medicineHint'),
      done: false,
      children: <AddMedicineActions />,
    },
    {
      key: 'reminders',
      icon: 'bell-ring-outline',
      title: remindersOk ? t('home.start.remindersDone') : t('home.start.reminders'),
      hint: t('home.start.remindersHint'),
      done: remindersOk === true,
      action: {
        label: t('home.batteryFix'),
        onPress: () => router.push('/battery-setup'),
        tour: 'home.reminders',
      },
    },
    {
      key: 'family',
      icon: 'account-multiple-plus-outline',
      title: familyCount > 1 ? t('home.start.familyDone') : t('home.start.family'),
      hint: premium ? t('home.start.familyPremium') : t('home.start.familyHint'),
      done: familyCount > 1,
      action: {
        label: t('home.start.add'),
        onPress: () => router.push(familyAtLimit ? '/premium' : '/add-dependent'),
        tour: 'home.family',
      },
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="headlineMedium" accessibilityRole="header" style={{ flex: 1 }}>
          {t('home.start.title')}
        </Text>
        <View style={styles.progress}>
          <Text variant="labelSmall" style={{ color: colors.onTintMint }}>
            {t('home.start.progress', { n: toBn(doneCount), total: toBn(steps.length) })}
          </Text>
        </View>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
        {t('home.start.subtitle')}
      </Text>
      <View style={styles.bar} accessible={false}>
        <View style={[styles.barFill, { width: `${(doneCount / steps.length) * 100}%` }]} />
      </View>
      <View>
        {steps.map((s, i) => (
          <StepRow key={s.key} step={s} last={i === steps.length - 1} />
        ))}
      </View>
    </Card>
  );
}

/**
 * No medicines on a routine that is not starting out: a family member's with nothing added yet, or
 * the user's own between courses. Says which, and offers the same scan button, without the
 * first-run steps. (A member's own phone never sees this: adding is the admin's.)
 */
export function AddMedicinesCard({ title, hint }: { title: string; hint: string }) {
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <IconTile icon="pill" tint="mint" size={44} />
        <Text variant="titleLarge" style={{ flex: 1 }}>
          {title}
        </Text>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
        {hint}
      </Text>
      <AddMedicineActions />
    </Card>
  );
}

/** Nothing left to do today, but medicines start again soon: say when, not "no medicines". */
export function NothingToday({ next }: { next: Dose }) {
  const t = useT();
  return (
    <Card tone="mint" style={styles.card}>
      <View style={styles.head}>
        <IconTile icon="calendar-check-outline" tint="mint" size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="titleLarge">{t('home.start.nothingToday')}</Text>
          <Text variant="bodyMedium" style={{ color: colors.onTintMint }}>
            {t('home.tomorrowFirst', { time: formatTimeBn(next.dueAt) })}
          </Text>
        </View>
      </View>
      <Button
        label={t('home.seeSchedule')}
        icon="calendar-month-outline"
        size="md"
        variant="secondary"
        onPress={() => router.push('/(tabs)/schedule')}
      />
    </Card>
  );
}

/**
 * What a reminder will look like, so a new user sees what the app does before adding anything.
 * Marked as an example and not pressable: it is a picture of a card, never a dose.
 */
export function ReminderPreview() {
  const t = useT();
  const when = formatClockBn(8, 0);
  return (
    <View
      style={styles.preview}
      accessible
      accessibilityLabel={`${t('home.start.previewLabel')}. ${t('home.start.previewTitle')}. ${t(
        'home.start.previewName',
      )}, ${when}. ${t('home.start.previewNote')}`}
    >
      <View style={styles.previewHead}>
        <Text variant="titleMedium" style={{ flex: 1 }}>
          {t('home.start.previewTitle')}
        </Text>
        <View style={styles.exampleChip}>
          <Text variant="labelSmall" style={{ color: colors.onSurfaceVariant }}>
            {t('home.start.previewLabel')}
          </Text>
        </View>
      </View>
      <View style={styles.previewCard}>
        <IconTile icon="pill" tint="sun" size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="titleMedium">{t('home.start.previewName')}</Text>
          <Text variant="caption">{t('home.start.previewDetail')}</Text>
        </View>
        <View style={styles.whenChip}>
          <Icon name="bell-ring-outline" size={14} color="onTintSun" />
          <Text variant="labelSmall" style={{ color: colors.onTintSun }}>
            {when}
          </Text>
        </View>
      </View>
      <Text variant="caption">{t('home.start.previewNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  progress: {
    backgroundColor: colors.tintMint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  bar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceContainerLow,
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  step: { paddingVertical: 12, gap: 12 },
  stepDivider: { borderBottomWidth: 1, borderBottomColor: colors.surfaceContainerLow },
  stepTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBody: { paddingLeft: 44 },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: colors.primary },
  checkOpen: { backgroundColor: colors.tintMint, borderWidth: 1, borderColor: colors.primary },
  rowAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    justifyContent: 'flex-end',
    paddingLeft: 8,
  },
  preview: {
    gap: 10,
    padding: 16,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.outlineVariant,
  },
  previewHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exampleChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: colors.surfaceContainerLow,
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceContainerLowest,
  },
  whenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.tintSun,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
