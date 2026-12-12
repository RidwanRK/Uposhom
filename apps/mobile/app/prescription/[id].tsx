import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { PrescriptionMedicine, PrescriptionMedicineGuide } from '@uposhom/shared';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { Disclaimer, ErrorState, IconTile, Loading } from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { useNow, usePrescription } from '../../src/hooks/queries';
import { useLang, useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { MIN_TOUCH } from '../../src/theme/spacing';
import { toBn } from '../../src/utils/bangla';
import { dhakaDateKey, formatShortDateBn } from '../../src/utils/dates';
import { mealLabel } from '../../src/utils/meal';

/** Bilingual Prescription Summary screen (opened from Health Vault or post-confirm sheet). */
export default function PrescriptionDetail() {
  const t = useT();
  const lang = useLang();
  const today = dhakaDateKey(useNow());
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isLoading, isError, error, refetch } = usePrescription(id ? String(id) : undefined);

  const notes = data?.clinicalNotes ?? null;
  const summary = data?.summary ?? null;
  const overview = summary ? (lang === 'en' ? summary.overviewEn : summary.overviewBn) : null;
  const isFinished = Boolean(
    data && data.items.every((i) => !i.asNeeded && !!i.courseEndsOn && i.courseEndsOn < today),
  );

  const hasNotes = Boolean(
    notes &&
      (notes.doctorName ||
        notes.diagnosis ||
        notes.followUp ||
        notes.symptoms.length > 0 ||
        notes.vitals.length > 0 ||
        notes.investigations.length > 0 ||
        notes.advice.length > 0),
  );

  return (
    <>
      <Header title={t('rx.summaryTitle')} />
      <Screen edges={['bottom']}>
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconTile
                icon="file-document-outline"
                tint={data.active ? 'mint' : 'peach'}
                size={48}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleLarge">
                  {notes?.doctorName || formatShortDateBn(data.confirmedAt)}
                </Text>
                <Text variant="caption">
                  {[
                    notes?.specialty,
                    notes?.doctorName ? formatShortDateBn(data.confirmedAt) : null,
                    notes?.visitDate,
                  ]
                    .filter(Boolean)
                    .join(' · ') || formatShortDateBn(data.confirmedAt)}
                </Text>
              </View>
              {!data.active ? (
                <Badge tone="gray" icon="bell-off-outline" label={t('rx.off')} />
              ) : isFinished ? (
                <Badge tone="gray" label={t('rx.finished')} />
              ) : (
                <Badge tone="green" icon="check-circle-outline" label={t('rx.current')} />
              )}
            </View>

            {/* Plain-language bilingual overview */}
            <Card style={{ gap: 10, backgroundColor: colors.tintMint }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="text-box-check-outline" size={22} color="primary" />
                <Text variant="titleMedium" style={{ color: colors.primary }}>
                  {t('rx.summaryOverview')}
                </Text>
              </View>
              <Text variant="bodyLarge" color="onSurface">
                {overview || t('rx.summaryEmpty')}
              </Text>
              {notes?.followUp ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                  <Icon name="calendar-clock" size={18} color="primary" />
                  <Text variant="bodyMedium" style={{ color: colors.primary }}>
                    {t('rx.summaryFollowUp')}: {notes.followUp}
                  </Text>
                </View>
              ) : null}
            </Card>

            {/* Doctor's clinical notes */}
            {hasNotes && notes ? (
              <Card style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="stethoscope" size={22} color="primary" />
                  <Text variant="titleMedium">{t('rx.summaryDoctorNotes')}</Text>
                </View>

                {notes.diagnosis ? (
                  <NoteBlock label={t('rx.summaryDiagnosis')} values={[notes.diagnosis]} />
                ) : null}
                {notes.symptoms.length > 0 ? (
                  <NoteBlock label={t('rx.summarySymptoms')} values={notes.symptoms} chips />
                ) : null}
                {notes.vitals.length > 0 ? (
                  <NoteBlock label={t('rx.summaryVitals')} values={notes.vitals} chips />
                ) : null}
                {notes.investigations.length > 0 ? (
                  <NoteBlock
                    label={t('rx.summaryInvestigations')}
                    values={notes.investigations}
                    chips
                  />
                ) : null}
                {notes.advice.length > 0 ? (
                  <NoteBlock label={t('rx.summaryAdvice')} values={notes.advice} />
                ) : null}
              </Card>
            ) : null}

            {/* Medicines explained */}
            <View style={{ gap: 10 }}>
              <Text variant="titleMedium">{t('rx.summaryMedicines')}</Text>
              {summary && summary.medicineGuides.length > 0
                ? summary.medicineGuides.map((g, idx) => (
                    <MedicineGuideCard key={`${g.brandName}:${idx}`} guide={g} />
                  ))
                : data.items.map((m, idx) => (
                    <FallbackMedicineCard key={`${m.brandName}:${idx}`} med={m} />
                  ))}
            </View>

            <Disclaimer text={t('rx.summaryDisclaimer')} />
          </>
        ) : null}
      </Screen>
    </>
  );
}

function NoteBlock({
  label,
  values,
  chips,
}: {
  label: string;
  values: string[];
  chips?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption">{label}</Text>
      {chips ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {values.map((v, i) => (
            <Badge key={`${v}:${i}`} tone="gray" label={v} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          {values.map((v, i) => (
            <Text key={`${v}:${i}`} variant="bodyMedium" color="onSurface">
              {values.length > 1 ? `• ${v}` : v}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function MedicineGuideCard({ guide }: { guide: PrescriptionMedicineGuide }) {
  const t = useT();
  const lang = useLang();
  const purpose = lang === 'en' ? (guide.purposeEn ?? guide.purposeBn) : (guide.purposeBn ?? guide.purposeEn);
  const schedule = lang === 'en' ? guide.scheduleEn : guide.scheduleBn;
  const hasDetails = Boolean(
    purpose || guide.precautionsBn || guide.precautionsEn || guide.dietaryAdviceBn || guide.dietaryAdviceEn,
  );
  const [open, setOpen] = useState(guide.isCritical);

  const diet = lang === 'en' ? (guide.dietaryAdviceEn ?? guide.dietaryAdviceBn) : (guide.dietaryAdviceBn ?? guide.dietaryAdviceEn);
  const precaution = lang === 'en' ? (guide.precautionsEn ?? guide.precautionsBn) : (guide.precautionsBn ?? guide.precautionsEn);

  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="titleMedium">
            {[guide.brandName, guide.dosageStrength].filter(Boolean).join(' ')}
          </Text>
          {guide.genericName ? <Text variant="caption">{guide.genericName}</Text> : null}
        </View>
        {guide.isCritical ? <Badge tone="coral" icon="alert" label={t('confirm.critical')} /> : null}
      </View>

      <Text variant="bodyMedium" color="onSurface">
        {schedule}
      </Text>

      {hasDetails ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen((v) => !v)}
            style={{
              minHeight: MIN_TOUCH,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color="primary" />
            <Text variant="bodyMedium" style={{ color: colors.primary }}>
              {open ? t('rx.summaryHideDetails') : t('rx.summaryShowDetails')}
            </Text>
          </Pressable>

          {open ? (
            <View
              style={{
                gap: 8,
                backgroundColor: colors.tintMint,
                padding: 12,
                borderRadius: 12,
              }}
            >
              {purpose ? (
                <View style={{ gap: 2 }}>
                  <Text variant="caption">{t('rx.summaryPurpose')}</Text>
                  <Text variant="bodyMedium" color="onSurface">
                    {purpose}
                  </Text>
                </View>
              ) : null}
              {diet ? (
                <View style={{ gap: 2 }}>
                  <Text variant="caption">{t('rx.summaryDiet')}</Text>
                  <Text variant="bodyMedium" color="onSurface">
                    {diet}
                  </Text>
                </View>
              ) : null}
              {precaution ? (
                <View style={{ gap: 2 }}>
                  <Text variant="caption">{t('rx.summaryPrecaution')}</Text>
                  <Text variant="bodyMedium" color="onSurface">
                    {precaution}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function FallbackMedicineCard({ med }: { med: PrescriptionMedicine }) {
  const t = useT();
  const detail = [
    med.asNeeded ? t('rx.asNeeded') : toBn(med.pattern),
    mealLabel(t, med.mealRelation),
    med.durationDays ? t('rx.days', { n: toBn(med.durationDays) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card style={{ gap: 4 }}>
      <Text variant="titleMedium">{[med.brandName, med.strength].filter(Boolean).join(' ')}</Text>
      <Text variant="bodyMedium">{detail}</Text>
    </Card>
  );
}
