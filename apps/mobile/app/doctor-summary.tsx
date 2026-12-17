import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { DoctorSummary, MedicineAtTime } from '@uposhom/shared';
import { api } from '../src/api/endpoints';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Header } from '../src/components/Header';
import { Banner, Disclaimer, EmptyState, Loading } from '../src/components/Misc';
import { Screen } from '../src/components/Screen';
import { Segmented } from '../src/components/Segmented';
import { Text } from '../src/components/Text';
import { TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { useActiveProfile } from '../src/hooks/queries';
import { usePaymentGate } from '../src/hooks/usePaymentGate';
import { useT } from '../src/i18n';
import { toBn } from '../src/utils/bangla';
import { formatDateBn, formatShortDateBn, formatTimeBn } from '../src/utils/dates';
import { errorMessage } from '../src/utils/errors';
import { medicineAtTimeLine } from '../src/utils/medicineAtTime';
import { summaryHtml, type SummaryLabels } from '../src/utils/summaryPdf';

type Scope = 'one' | '7' | '30';

/**
 * Screen 16: Doctor summary. "This entry" is one journal entry; "7 days" and "30 days" put every entry
 * of that period (a headache in the morning, a fever in the evening, ...) in one summary and one PDF.
 * A structured card with a "not a diagnosis" footer, then view the PDF or share
 * it through the Android share sheet. Premium accounts generate it freely; Free accounts see the
 * pay-per-use sheet first (the server answers 402 PAYMENT_REQUIRED for DOCTOR_SUMMARY).
 */
export default function DoctorSummaryScreen() {
  const t = useT();
  const gate = usePaymentGate();
  const { profile } = useActiveProfile();
  const { summaryId } = useLocalSearchParams<{ summaryId?: string }>();
  const [scope, setScope] = useState<Scope>(summaryId ? 'one' : '7');
  const [summary, setSummary] = useState<DoctorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [pdfBusy, setPdfBusy] = useState<'view' | 'share' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setMessage(null);
    setSummary(null);
    try {
      const days = scope === 'one' ? undefined : scope === '30' ? 30 : 7;
      const fetchIt = () => api.summaries.doctor(profile.id, summaryId, days);
      let res;
      try {
        res = await fetchIt();
      } catch (e) {
        // Free tier: pay per use (৳৫), then ask again.
        if (gate.paymentPurpose(e) && (await gate.requestPayment('DOCTOR_SUMMARY')))
          res = await fetchIt();
        else throw e;
      }
      setSummary(res.summary);
    } catch (e) {
      setMessage(errorMessage(e, t));
    } finally {
      setLoading(false);
    }
  }, [profile, summaryId, scope, gate, t]);

  useEffect(() => {
    void load();
  }, [profile?.id, summaryId, scope]);

  const labels: SummaryLabels = {
    title: t('doctorSummary.title'),
    symptoms: t('doctorSummary.symptoms'),
    onset: t('doctorSummary.onset'),
    duration: t('doctorSummary.duration'),
    severity: t('doctorSummary.severity'),
    triggers: t('doctorSummary.triggers'),
    associated: t('doctorSummary.associated'),
    medicines: t('doctorSummary.medicines'),
    recent: t('doctorSummary.recent'),
    disclaimer: t('doctorSummary.disclaimer'),
    entries: t('doctorSummary.entries'),
    when: t('doctorSummary.when'),
    emergency: t('doctorSummary.emergency'),
    details: t('doctorSummary.details'),
    qa: t('doctorSummary.qa'),
    skipped: t('doctorSummary.skipped'),
    medicinesThen: t('doctorSummary.medicinesThen'),
    noMedicinesThen: t('doctorSummary.noMedicinesThen'),
  };

  const when = (iso: string) => `${formatShortDateBn(iso)}, ${formatTimeBn(iso)}`;
  const periodText = summary?.period
    ? `${formatShortDateBn(summary.period.from)} – ${formatShortDateBn(summary.period.to)}`
    : null;

  const html = () =>
    summary && profile
      ? summaryHtml(summary, profile.name, periodText ?? formatDateBn(Date.now()), labels, {
          when,
          medicine: (m) => medicineAtTimeLine(t, m),
        })
      : '';
  const emptyPeriod = !!summary?.entries && summary.entries.length === 0;
  useGuide('summary', !!summary && !emptyPeriod);

  const view = async () => {
    setPdfBusy('view');
    try {
      await Print.printAsync({ html: html() });
    } catch {
      setMessage(t('common.errorGeneric'));
    } finally {
      setPdfBusy(null);
    }
  };

  const share = async () => {
    setPdfBusy('share');
    try {
      const { uri } = await Print.printToFileAsync({ html: html() });
      if (await Sharing.isAvailableAsync())
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: t('doctorSummary.title'),
        });
      else setMessage(t('doctorSummary.notAvailable'));
    } catch {
      setMessage(t('common.errorGeneric'));
    } finally {
      setPdfBusy(null);
    }
  };

  return (
    <>
      <Header title={t('doctorSummary.title')} />
      <Screen
        edges={['bottom']}
        footer={
          summary && !emptyPeriod ? (
            // Side by side: both are equal choices for the same summary.
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TourTarget id="summary.share" style={{ flex: 1 }}>
                <Button
                  label={t('doctorSummary.share')}
                  icon="share-variant"
                  variant="secondary"
                  loading={pdfBusy === 'share'}
                  onPress={share}
                />
              </TourTarget>
              <TourTarget id="summary.view" style={{ flex: 1 }}>
                <Button
                  label={t('doctorSummary.view')}
                  icon="file-pdf-box"
                  loading={pdfBusy === 'view'}
                  onPress={view}
                />
              </TourTarget>
            </View>
          ) : undefined
        }
      >
        <TourTarget id="summary.range">
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              ...(summaryId ? [{ value: 'one' as const, label: t('doctorSummary.scopeOne') }] : []),
              { value: '7' as const, label: t('doctorSummary.scopeWeek') },
              { value: '30' as const, label: t('doctorSummary.scopeMonth') },
            ]}
          />
        </TourTarget>
        {loading ? <Loading label={t('doctorSummary.generating')} /> : null}
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}
        {!loading && !summary && !message ? (
          <EmptyState
            icon="file-document-outline"
            title={t('doctorSummary.none')}
            actionLabel={t('symptoms.title')}
            onAction={() => router.push('/symptoms')}
          />
        ) : null}
        {emptyPeriod ? (
          <EmptyState icon="calendar-blank-outline" title={t('doctorSummary.emptyPeriod')} />
        ) : null}
        {summary && !emptyPeriod ? (
          <>
            <Card style={{ gap: 8 }}>
              <Field label={t('doctorSummary.period')} value={periodText ?? undefined} />
              <Field label={t('doctorSummary.symptoms')} value={summary.symptoms} />
              {summary.entries ? null : (
                <>
                  {summary.medicinesThen ? <MedicinesThen list={summary.medicinesThen} /> : null}
                  <Field label={t('doctorSummary.onset')} value={summary.onset} />
                  <Field label={t('doctorSummary.duration')} value={summary.duration} />
                  <Field label={t('doctorSummary.severity')} value={summary.severity} />
                  <Field label={t('doctorSummary.triggers')} value={summary.triggers} />
                  <Field label={t('doctorSummary.associated')} value={summary.associated} />
                </>
              )}
              <Field
                label={t('doctorSummary.medicines')}
                value={summary.currentMedicines.join(', ')}
              />
              <Field
                label={t('doctorSummary.recent')}
                value={summary.recentPrescriptions.join(', ')}
              />
            </Card>
            {summary.entries?.length ? (
              <Card style={{ gap: 12 }}>
                <Text variant="titleMedium" color="onSurface">
                  {t('doctorSummary.entries')}
                </Text>
                {summary.entries.map((e, i) => (
                  <View key={`${e.loggedAt}-${i}`} style={{ gap: 2 }}>
                    <Text variant="caption">{when(e.loggedAt)}</Text>
                    <Text variant="bodyLarge" color={e.redFlag ? 'error' : 'onSurface'}>
                      {e.redFlag ? `${e.symptoms} · ${t('doctorSummary.emergency')}` : e.symptoms}
                    </Text>
                    {[e.severity, e.duration].filter(Boolean).length ? (
                      <Text variant="caption">
                        {[e.severity, e.duration].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                    {e.medicines ? <MedicinesThen list={e.medicines} /> : null}
                  </View>
                ))}
              </Card>
            ) : null}
            {!summary.entries && summary.qa?.length ? (
              <Card style={{ gap: 10 }}>
                <Text variant="titleMedium" color="onSurface">
                  {t('doctorSummary.qa')}
                </Text>
                {summary.qa.map((q, i) => (
                  <View key={i} style={{ gap: 2 }}>
                    <Text variant="caption">{`${toBn(i + 1)}. ${q.question}`}</Text>
                    <Text variant="bodyLarge" color={q.answer ? 'onSurface' : 'onSurfaceVariant'}>
                      {q.answer ?? t('doctorSummary.skipped')}
                    </Text>
                  </View>
                ))}
              </Card>
            ) : null}
            <Disclaimer text={t('doctorSummary.disclaimer')} />
          </>
        ) : null}
      </Screen>
    </>
  );
}

/** What the person was on when the symptom was recorded. */
function MedicinesThen({ list }: { list: MedicineAtTime[] }) {
  const t = useT();
  return (
    <View style={{ gap: 2, paddingTop: 4 }}>
      <Text variant="caption">{t('doctorSummary.medicinesThen')}</Text>
      {list.length ? (
        list.map((m) => (
          <Text key={m.name} variant="bodyMedium" color="onSurface">
            {medicineAtTimeLine(t, m)}
          </Text>
        ))
      ) : (
        <Text variant="bodyMedium">{t('doctorSummary.noMedicinesThen')}</Text>
      )}
    </View>
  );
}

function Field({ label, value }: { label: string; value?: string | undefined }) {
  if (!value) return null;
  return (
    <View>
      <Text variant="caption">{label}</Text>
      <Text variant="bodyLarge" color="onSurface">
        {value}
      </Text>
    </View>
  );
}
