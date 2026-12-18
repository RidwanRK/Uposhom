import { useQueryClient } from '@tanstack/react-query';
import { Linking, RefreshControl, View } from 'react-native';
import { useState } from 'react';
import type { AlertItem } from '@uposhom/shared';
import { api } from '../src/api/endpoints';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Badge } from '../src/components/Chip';
import { Header } from '../src/components/Header';
import { type IconName } from '../src/components/Icon';
import { Banner, EmptyState, ErrorState, IconTile, Loading } from '../src/components/Misc';
import { PulseDot } from '../src/components/Motion';
import { Text } from '../src/components/Text';
import { TourScrollView, TourTarget } from '../src/components/TourTarget';
import { useGuide } from '../src/hooks/useGuide';
import { qk, useAlerts } from '../src/hooks/queries';
import { useT } from '../src/i18n';
import { colors, type TintName } from '../src/theme/colors';
import { durationBn, formatTimeBn, relativeAgoBn } from '../src/utils/dates';
import { errorMessage } from '../src/utils/errors';

const ICONS: Record<AlertItem['type'], { icon: IconName; tint: TintName }> = {
  MISSED_DOSE: { icon: 'alert-circle-outline', tint: 'peach' },
  REFILL_DUE: { icon: 'package-variant', tint: 'sun' },
  FOLLOW_UP: { icon: 'calendar-clock', tint: 'sky' },
  WEEKLY_DIGEST: { icon: 'chart-line', tint: 'mint' },
  SMS_FAILURE: { icon: 'message-alert-outline', tint: 'rose' },
};

/**
 * Screen 13: alerts inbox and caregiver acknowledge. Newest first, for every profile the user can see.
 * Acknowledging a missed-dose alert stops the secondary-caregiver alert. Acknowledged cards turn gray
 * and stay in the list.
 */
export default function Alerts() {
  const t = useT();
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch, isRefetching } = useAlerts();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The button guide points at the first missed dose that still has its buttons.
  const guideId = data?.alerts.find(
    (a) => a.type === 'MISSED_DOSE' && !a.acknowledged && a.doseId,
  )?.id;
  useGuide('alerts', !!guideId);

  const acknowledge = async (a: AlertItem) => {
    if (!a.doseId) return;
    setBusyId(a.id);
    setMessage(null);
    try {
      await api.doses.acknowledge(a.doseId);
      await qc.invalidateQueries({ queryKey: qk.alerts });
    } catch (e) {
      setMessage(errorMessage(e, t));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <Header title={t('alerts.title')} />
      <TourScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, gap: 14, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            colors={[colors.primary]}
          />
        }
      >
        {message ? <Banner icon="alert-circle-outline" text={message} /> : null}
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && data.alerts.length === 0 ? (
          <EmptyState icon="bell-check-outline" title={t('alerts.empty')} />
        ) : null}

        {data?.alerts.map((a) => {
          const done = a.acknowledged;
          const missed = a.type === 'MISSED_DOSE';
          return (
            <Card
              key={a.id}
              tone={done ? 'low' : missed ? 'peach' : 'surface'}
              borderColor={!done && missed ? colors.snooze : undefined}
              style={[
                { gap: 10 },
                done ? { opacity: 0.7 } : null,
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <IconTile icon={ICONS[a.type].icon} tint={ICONS[a.type].tint} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="titleMedium" style={{ flexShrink: 1 }}>
                      {a.title}
                    </Text>
                    {!done && missed ? <PulseDot color={colors.snooze} size={10} /> : null}
                  </View>
                  <Text variant="caption">
                    {a.profileName} · {relativeAgoBn(a.createdAt)}
                  </Text>
                </View>
              </View>

              {a.type === 'MISSED_DOSE' && a.medicine ? (
                <View style={{ gap: 2 }}>
                  <Text variant="bodyLarge">{a.medicine}</Text>
                  {a.dueAt ? (
                    <Text variant="bodyMedium">
                      {t('alerts.due')}: {formatTimeBn(a.dueAt)}
                      {a.overdueMinutes != null
                        ? ` · ${t('alerts.late', { d: durationBn(a.overdueMinutes) })}`
                        : ''}
                    </Text>
                  ) : null}
                </View>
              ) : a.body ? (
                <Text variant="bodyLarge" color="onSurface">
                  {a.body}
                </Text>
              ) : null}

              {done ? (
                <Badge
                  tone="gray"
                  icon="check"
                  label={`${t('alerts.acknowledged')}${a.acknowledgedAt ? ` · ${formatTimeBn(a.acknowledgedAt)}` : ''}`}
                />
              ) : missed && a.doseId ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TourTarget id="alerts.seen" when={a.id === guideId} style={{ flex: 1 }}>
                    <Button
                      label={t('alerts.acknowledge')}
                      icon="eye-check-outline"
                      loading={busyId === a.id}
                      onPress={() => acknowledge(a)}
                    />
                  </TourTarget>
                  {a.callPhone ? (
                    <TourTarget id="alerts.call" when={a.id === guideId} style={{ flex: 1 }}>
                      <Button
                        label={t('common.call')}
                        icon="phone"
                        variant="secondary"
                        onPress={() => void Linking.openURL(`tel:${a.callPhone}`)}
                      />
                    </TourTarget>
                  ) : null}
                </View>
              ) : null}
            </Card>
          );
        })}
      </TourScrollView>
    </>
  );
}
