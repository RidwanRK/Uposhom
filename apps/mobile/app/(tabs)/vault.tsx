import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Badge } from '../../src/components/Chip';
import { HistoryView } from '../../src/components/HistoryView';
import { Icon } from '../../src/components/Icon';
import {
  ActionCard,
  Banner,
  EmptyState,
  ErrorState,
  IconTile,
  Loading,
  SectionTitle,
} from '../../src/components/Misc';
import { PressableScale, useDelayedSwap } from '../../src/components/Motion';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { qk, useActiveProfile, useMemberPhone, useTodayDoses } from '../../src/hooks/queries';
import { usePaymentGate } from '../../src/hooks/usePaymentGate';
import { useLang, useT } from '../../src/i18n';
import { medicineNames } from '../../src/utils/drug';
import { colors } from '../../src/theme/colors';
import { formatShortDateBn } from '../../src/utils/dates';
import { errorMessage } from '../../src/utils/errors';
import { prepareImage } from '../../src/utils/image';

type Seg = 'rx' | 'reports' | 'history';

/** Screen 5: Health Vault. Prescription vault, lab report vault, and history (Screen 8) as segments. */
export default function Vault() {
  const t = useT();
  const [seg, setSeg] = useState<Seg>('rx');
  const panel = useDelayedSwap(seg);
  const { profile } = useActiveProfile();
  // A member's own phone reads the vault but adds nothing (scans, uploads and checks may cost).
  const { member: locked } = useMemberPhone();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ gap: 2 }}>
        <Text variant="headlineLarge" accessibilityRole="header">
          {t('vault.title')}
        </Text>
        <Text variant="bodyMedium">{t('vault.subtitle')}</Text>
      </View>
      {locked ? null : (
        <View style={styles.quick}>
          <ActionCard
            icon="line-scan"
            tint="sky"
            label={t('vault.addScan')}
            onPress={() => router.push('/scan')}
          />
          <ActionCard
            icon="heart-pulse"
            tint="rose"
            label={t('vault.symptoms')}
            onPress={() => router.push('/symptoms')}
          />
        </View>
      )}
      <Segmented<Seg>
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'rx', label: t('vault.segPrescriptions') },
          { value: 'reports', label: t('vault.segReports') },
          { value: 'history', label: t('vault.segHistory') },
        ]}
      />
      <Animated.View style={panel.style}>
        {panel.shown === 'rx' ? <RxList profileId={profile?.id} readOnly={locked} /> : null}
        {panel.shown === 'reports' ? (
          <ReportList profileId={profile?.id} readOnly={locked} />
        ) : null}
        {panel.shown === 'history' ? <HistoryView profileId={profile?.id} /> : null}
      </Animated.View>
    </ScrollView>
  );
}

/** Current medicines, as the server's schedule lists them. (No prescription-list endpoint exists yet.) */
function RxList({ profileId, readOnly }: { profileId: string | undefined; readOnly: boolean }) {
  const t = useT();
  const lang = useLang();
  const { data, isLoading, isError, error, refetch } = useTodayDoses(profileId);
  const meds = useMemo(() => {
    const m = new Map<string, { name: string; sub: string; critical: boolean }>();
    for (const d of data?.doses ?? []) {
      if (!m.has(d.medicine))
        m.set(d.medicine, {
          name: medicineNames(d.medicine, d.medicineBn).primary,
          sub: d.medicine,
          critical: !!d.isCritical,
        });
    }
    return [...m.values()];
    // lang: names are picked per language, so recompute when it changes.
  }, [data, lang]);

  if (isLoading && !data) return <Loading label={t('common.loading')} />;
  if (isError && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (meds.length === 0)
    return (
      <EmptyState
        icon="file-document-outline"
        title={t('vault.emptyRx')}
        {...(readOnly
          ? {}
          : { actionLabel: t('vault.addScan'), onAction: () => router.push('/scan') })}
      />
    );
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('vault.todaysMedicines')}</SectionTitle>
      {meds.map((m) => (
        <Card key={m.sub} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconTile icon="pill" tint="mint" />
          <View style={{ flex: 1 }}>
            <Text variant="titleMedium">{m.name}</Text>
            {m.name !== m.sub ? <Text variant="caption">{m.sub}</Text> : null}
          </View>
          {m.critical ? (
            <Badge tone="amber" icon="alert-circle" label={t('dose.criticalBadge')} />
          ) : null}
        </Card>
      ))}
    </View>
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
        <Button
          label={t('vault.addReport')}
          icon="file-plus-outline"
          variant="secondary"
          loading={busy}
          onPress={addReport}
        />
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
  content: { paddingHorizontal: 20, paddingTop: 4, gap: 16, paddingBottom: 32 },
  quick: { flexDirection: 'row', gap: 10 },
});
