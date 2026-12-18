import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { api } from '../src/api/endpoints';
import { BottomSheet } from '../src/components/BottomSheet';
import { Button } from '../src/components/Button';
import { Chip } from '../src/components/Chip';
import { ClinicalNotesEditor } from '../src/components/ClinicalNotesEditor';
import { ConfirmItemCard, type ItemErrors } from '../src/components/ConfirmItemCard';
import { Header } from '../src/components/Header';
import { Icon } from '../src/components/Icon';
import { ActionBar } from '../src/components/ActionBar';
import { Banner } from '../src/components/Misc';
import { Text } from '../src/components/Text';
import { ZoomableImage } from '../src/components/ZoomableImage';
import { TourScrollView, TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { qk, useActiveProfile } from '../src/hooks/queries';
import { tCount, useLang, useT } from '../src/i18n';
import { refreshReminders } from '../src/notifications/reminders';
import { hasClinicalNotes, useDraft, type DraftItem } from '../src/store/draft';
import { colors } from '../src/theme/colors';
import { dosesPerDay } from '../src/utils/doseTimes';
import { errorMessage, manualInputProblems, reasonText } from '../src/utils/errors';
import { normalizePattern } from '../src/utils/patterns';
import { savePhoto } from '../src/utils/prescriptionPhotos';

/** The person gave this medicine its own clock times (they only count when not related to food). */
const pickedTimes = (i: DraftItem) =>
  i.mealRelation === 'NONE' && !!i.times && i.times.length === dosesPerDay(i.pattern);

/**
 * Screen 3: side-by-side visual confirmation (safety critical). No schedule is created until a person
 * has compared the photo with every parsed field and pressed confirm. The AI never decides a dose.
 * Without a scan (useDraft.startManual) it is the form to type medicines in by hand.
 */
export default function Confirm() {
  const t = useT();
  const lang = useLang();
  const { height } = useWindowDimensions();
  const qc = useQueryClient();
  const { profile, profiles, setActive } = useActiveProfile();
  const {
    draftId,
    imageUri,
    transcript,
    items,
    clinicalNotes,
    update,
    updateNotes,
    add,
    remove,
    reset,
  } = useDraft();
  const [showText, setShowText] = useState(false);
  const [errors, setErrors] = useState<Record<string, ItemErrors>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<{
    prescriptionId: string;
    count: number;
    summary: string;
  } | null>(null);

  /** Typed in by hand: no photo to compare with, and no prescription behind it. */
  const manual = !draftId;
  useGuide('confirm', items.length > 0 && !success);
  const topHeight = Math.round(height * 0.4);

  const validate = (): { ok: boolean; unconfirmedOnly: boolean } => {
    const e: Record<string, ItemErrors> = {};
    let hasOtherError = false;
    let hasUnconfirmed = false;
    for (const i of items) {
      const err: ItemErrors = {};
      if (!i.brandName.trim()) {
        err.brand = true;
        hasOtherError = true;
      } else if (!i.brandConfirmed) {
        err.unconfirmedBrand = true;
        hasUnconfirmed = true;
      }
      if (!normalizePattern(i.pattern).valid) {
        err.pattern = true;
        hasOtherError = true;
      }
      if (!(i.durationDays >= 1)) {
        err.duration = true;
        hasOtherError = true;
      }
      // Two doses at the same minute: the server would refuse them too.
      if (pickedTimes(i) && new Set(i.times).size !== i.times!.length) {
        err.reasons = [reasonText('BAD_TIMES', t)];
        hasOtherError = true;
      }
      if (err.reasons || err.brand || err.unconfirmedBrand || err.pattern || err.duration)
        e[i.key] = err;
    }
    setErrors(e);
    return { ok: Object.keys(e).length === 0, unconfirmedOnly: hasUnconfirmed && !hasOtherError };
  };

  const confirm = async () => {
    setMessage(null);
    if (items.length === 0) {
      setMessage(t('confirm.noItems'));
      return;
    }
    const v = validate();
    if (!v.ok) {
      setMessage(v.unconfirmedOnly ? t('confirm.needBrandConfirm') : t('confirm.needFix'));
      return;
    }
    if (!profile) return;
    setBusy(true);
    try {
      const res = await api.prescriptions.confirm(
        draftId ?? 'new',
        profile.id,
        items.map((i) => ({
          brandName: i.brandName.trim(),
          dosageStrength: i.strength.trim(),
          form: i.form,
          parsedPattern: normalizePattern(i.pattern).canonical,
          mealRelation: i.mealRelation,
          ...(pickedTimes(i) ? { times: i.times } : {}),
          durationDays: i.durationDays,
          isCritical: i.isCritical,
          pillCount: i.pillCount,
        })),
        hasClinicalNotes(clinicalNotes) ? clinicalNotes : undefined,
      );
      void qc.invalidateQueries({ queryKey: qk.doses(profile.id) });
      void qc.invalidateQueries({ queryKey: qk.circle });
      void qc.invalidateQueries({ queryKey: qk.prescriptions });
      void qc.invalidateQueries({ queryKey: qk.insights(profile.id) });
      // The server does not keep the photo: this phone does, for "View prescription".
      if (imageUri) void savePhoto(res.prescriptionId, imageUri);
      // This profile may not be the one on Home: set its new alarms now.
      void refreshReminders();
      const summaryText = res.summary
        ? lang === 'en'
          ? res.summary.overviewEn
          : res.summary.overviewBn
        : res.banglaSummary;
      setSuccess({
        prescriptionId: res.prescriptionId,
        count: res.scheduledEventsCount,
        summary: summaryText,
      });
    } catch (e) {
      // The schedule engine never guesses: items it cannot schedule exactly come back with reasons.
      const problems = manualInputProblems(e);
      if (problems) {
        const mapped: Record<string, ItemErrors> = {};
        for (const p of problems) {
          const item = items[p.index];
          if (item) mapped[item.key] = { reasons: p.reasons.map((r) => reasonText(r, t)) };
        }
        setErrors(mapped);
        setMessage(t('confirm.needFix'));
      } else {
        setMessage(errorMessage(e, t));
      }
    } finally {
      setBusy(false);
    }
  };

  const finish = () => {
    reset();
    setSuccess(null);
    router.replace('/');
  };

  const openSummary = () => {
    const id = success?.prescriptionId;
    reset();
    setSuccess(null);
    if (id) router.replace(`/prescription/${id}`);
    else router.replace('/');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header
        title={manual ? t('confirm.titleManual') : t('confirm.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />

      {imageUri ? (
        <View style={{ height: topHeight, padding: 10, gap: 8 }}>
          <TourTarget id="confirm.photo" style={{ flex: 1 }}>
            <ZoomableImage uri={imageUri} />
          </TourTarget>
          {transcript ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showText }}
              onPress={() => setShowText((v) => !v)}
              style={styles.strip}
            >
              <Icon name={showText ? 'chevron-down' : 'chevron-up'} size={24} color="primary" />
              <Text variant="titleMedium" style={{ flex: 1 }}>
                {t('confirm.transcript')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {showText && transcript ? (
        <View style={styles.transcript}>
          <ScrollView style={{ maxHeight: height * 0.2 }}>
            <Text variant="bodyMedium" color="onSurface" selectable>
              {transcript}
            </Text>
          </ScrollView>
        </View>
      ) : null}

      {/* The list and the confirm bar rise above the keyboard, so the field being typed stays in view. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TourScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="bodyLarge">
            {manual ? t('confirm.reviewHintManual') : t('confirm.reviewHint')}
          </Text>
          {imageUri ? <Text variant="caption">{t('confirm.pinchHint')}</Text> : null}
          {/* Only while the form is empty: leaving it would lose what was typed. */}
          {manual && items.every((i) => !i.brandName.trim()) ? (
            <Button
              label={t('quick.link')}
              variant="tonal"
              icon="flash-outline"
              onPress={() => router.replace('/quick-dose')}
            />
          ) : null}

          {profiles.length > 1 ? (
            <TourTarget id="confirm.whom" style={{ gap: 6 }}>
              <Text variant="titleMedium">{t('confirm.forWhom')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {profiles.map((p) => (
                  <Chip
                    key={p.id}
                    label={p.name}
                    selected={p.id === profile?.id}
                    onPress={() => setActive(p.id)}
                  />
                ))}
              </View>
            </TourTarget>
          ) : null}

          {profile?.allergies ? (
            <Banner
              icon="alert-octagon-outline"
              text={t('confirm.allergyReminder', { text: profile.allergies })}
            />
          ) : null}

          {items.map((item, idx) => (
            <ConfirmItemCard
              key={item.key}
              item={item}
              index={idx}
              errors={errors[item.key]}
              mealTimes={profile?.mealTimes}
              onChange={(patch) => update(item.key, patch)}
              onRemove={() => remove(item.key)}
            />
          ))}
          {items.length === 0 ? (
            <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
              {t('confirm.noItems')}
            </Text>
          ) : null}
          {/* Another medicine, or one the scan missed, goes after the last one. */}
          <TourTarget id="confirm.more">
            <Button label={t('confirm.addMore')} variant="secondary" icon="plus" onPress={add} />
          </TourTarget>
          <TourTarget id="confirm.notes">
            <ClinicalNotesEditor notes={clinicalNotes} onChange={updateNotes} />
          </TourTarget>
        </TourScrollView>

        <ActionBar>
          {message ? (
            <Text
              variant="bodyMedium"
              style={{ color: colors.emergency, textAlign: 'center' }}
              accessibilityLiveRegion="assertive"
            >
              {message}
            </Text>
          ) : null}
          <TourTarget id="confirm.save">
            <Button
              label={manual ? t('confirm.confirmManual') : t('confirm.confirm')}
              size="lg"
              icon="check-all"
              loading={busy}
              onPress={confirm}
            />
          </TourTarget>
        </ActionBar>
      </KeyboardAvoidingView>

      <BottomSheet
        visible={!!success}
        onClose={finish}
        title={t('confirm.successTitle')}
        footer={
          <View style={{ gap: 10 }}>
            <Button
              label={manual ? t('confirm.viewSummaryManual') : t('confirm.viewSummary')}
              variant="tonal"
              icon="text-box-check-outline"
              onPress={openSummary}
            />
            <Button label={t('confirm.goHome')} size="lg" onPress={finish} />
          </View>
        }
      >
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Icon name="check-circle" size={56} color="taken" />
          <Text variant="titleMedium">
            {tCount(t, 'confirm.successCount', success?.count ?? 0)}
          </Text>
        </View>
        <View style={{ backgroundColor: colors.tintMint, padding: 14, borderRadius: 12 }}>
          <Text variant="bodyLarge" color="onSurface">
            {success?.summary}
          </Text>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 16, paddingBottom: 24 },
  strip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.tintMint,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  transcript: {
    marginHorizontal: 10,
    marginBottom: 6,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.tintMint,
  },
});
