import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { api } from '../../src/api/endpoints';
import { AddMedicineSheet } from '../../src/components/AddMedicineSheet';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { HistoryView } from '../../src/components/HistoryView';
import { Icon } from '../../src/components/Icon';
import {
  ActionCard,
  Banner,
  EmptyState,
  ErrorState,
  IconTile,
  Loading,
} from '../../src/components/Misc';
import { PressableScale, useDelayedSwap } from '../../src/components/Motion';
import { PrescriptionList } from '../../src/components/PrescriptionList';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { TourScrollView, TourTarget } from '../../src/components/TourTarget';
import { useGuide } from '../../src/hooks/useGuide';
import { qk, useActiveProfile, useMemberPhone } from '../../src/hooks/queries';
import { usePaymentGate } from '../../src/hooks/usePaymentGate';
import { useT } from '../../src/i18n';
import { colors } from '../../src/theme/colors';
import { formatShortDateBn } from '../../src/utils/dates';
import { errorMessage } from '../../src/utils/errors';
import { prepareImage } from '../../src/utils/image';

type Seg = 'rx' | 'reports' | 'history';

/** Screen 5: Health Vault. Prescription vault, lab report vault, and history (Screen 8) as segments. */
export default function Vault() {
  const t = useT();
  const [seg, setSeg] = useState<Seg>('rx');
  const [adding, setAdding] = useState(false);
  const panel = useDelayedSwap(seg);
  const { profile } = useActiveProfile();
  // A member's own phone reads the vault but adds nothing (scans, uploads and checks may cost).
  const { member: locked } = useMemberPhone();

  return (
    <TourScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ gap: 2 }}>
        <Text variant="displayLarge" accessibilityRole="header">
          {t('vault.title')}
        </Text>
        <Text variant="bodyMedium">{t('vault.subtitle')}</Text>
      </View>
      {locked ? null : (
        <View style={styles.quick}>
          <TourTarget id="vault.add" style={{ flex: 1 }}>
            <ActionCard
              icon="pill"
              tint="sky"
              label={t('addMedicine.title')}
              onPress={() => setAdding(true)}
            />
          </TourTarget>
          <TourTarget id="vault.symptoms" style={{ flex: 1 }}>
            <ActionCard
              icon="heart-pulse"
              tint="rose"
              label={t('vault.symptoms')}
              onPress={() => router.push('/symptoms')}
            />
          </TourTarget>
        </View>
      )}
      <TourTarget id="vault.sections">
        <Segmented<Seg>
          value={seg}
          onChange={setSeg}
          options={[
            { value: 'rx', label: t('vault.segPrescriptions') },
            { value: 'reports', label: t('vault.segReports') },
            { value: 'history', label: t('vault.segHistory') },
          ]}
        />
      </TourTarget>
      <Animated.View style={panel.style}>
        {panel.shown === 'rx' ? (
          <PrescriptionList profile={profile} readOnly={locked} onAdd={() => setAdding(true)} />
        ) : null}
        {panel.shown === 'reports' ? (
          <ReportList profileId={profile?.id} readOnly={locked} />
        ) : null}
        {panel.shown === 'history' ? <HistoryView profileId={profile?.id} /> : null}
      </Animated.View>
      <AddMedicineSheet visible={adding} onClose={() => setAdding(false)} />
    </TourScrollView>
  );
}

function ReportList({ profileId, readOnly }: { profileId: string | undefined; readOnly: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const gate = usePaymentGate();
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [...qk.reports, profileId],
    queryFn: () => api.reports.list(profileId),
  });
  useGuide('reports', !readOnly && !!data);

  const addReport = async () => {
    const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (pick.canceled || !pick.assets[0]) return;
    const a = pick.assets[0];
    setBusy(true);
    setUploadError(null);
    try {
      const file = await prepareImage(a.uri, a.width, a.height);
      const upload = () => api.reports.uploadAndParse(file, profileId);
      let report;
      try {
        report = await upload();
      } catch (e) {
        if (gate.paymentPurpose(e) && (await gate.requestPayment('REPORT_EXPLAIN')))
          report = await upload();
        else throw e;
      }
      await qc.invalidateQueries({ queryKey: qk.reports });
      router.push(`/report/${report.id}`);
    } catch (e) {
      setUploadError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Loading label={t('common.loading')} />;
  if (isError || !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <View style={{ gap: 12 }}>
      {readOnly ? null : (
        <TourTarget id="reports.add">
          <Button
            label={t('vault.addReport')}
            icon="file-plus-outline"
            variant="secondary"
            loading={busy}
            onPress={addReport}
          />
        </TourTarget>
      )}
      {uploadError ? <Banner icon="alert-circle-outline" text={uploadError} /> : null}
      {data.reports.length === 0 ? (
        <EmptyState icon="flask-outline" title={t('vault.emptyReports')} />
      ) : null}
      {data.reports.map((r) => (
        <PressableScale
          key={r.id}
          accessibilityRole="button"
          onPress={() => router.push(`/report/${r.id}`)}
        >
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconTile icon="flask-outline" tint="lilac" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="titleMedium">{r.testType}</Text>
              <Text variant="bodyMedium">{r.center}</Text>
              <Text variant="caption">{formatShortDateBn(`${r.date}T12:00:00+06:00`)}</Text>
            </View>
            <Icon name="chevron-right" size={26} color="onSurfaceVariant" />
          </Card>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, gap: 18, paddingBottom: 32 },
  quick: { flexDirection: 'row', gap: 10 },
});
