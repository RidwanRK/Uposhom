import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, View } from 'react-native';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Halo } from '../src/components/Misc';
import { Screen } from '../src/components/Screen';
import { Text } from '../src/components/Text';
import { qk } from '../src/hooks/queries';
import { tCount, useLang, useT } from '../src/i18n';
import { setShowOverLockScreen } from '../src/notifications/doseAlarm';
import {
  findRingingAlarms,
  handleReminderAction,
  onAlarmsChanged,
  type ReminderAction,
  type RingingAlarm,
} from '../src/notifications/reminders';
import { formatTimeBn } from '../src/utils/dates';
import { medicineNames } from '../src/utils/drug';

/**
 * The ringing medicine alarm, over the lock screen if need be. Every medicine due at that time is
 * listed in this one alarm, and either answer applies to all of them. The sound belongs to the
 * notification and stops when it is answered.
 */
export default function Alarm() {
  const t = useT();
  useLang(); // the time and medicine name follow the app language too
  const qc = useQueryClient();
  const [alarms, setAlarms] = useState<RingingAlarm[] | null>(null);
  const [answering, setAnswering] = useState<string | null>(null);

  const refresh = useCallback(() => void findRingingAlarms().then(setAlarms), []);

  useEffect(() => {
    refresh();
    const off = onAlarmsChanged(refresh);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      off();
      sub.remove();
    };
  }, [refresh]);

  useEffect(() => {
    setShowOverLockScreen(true);
    // Only the two answers leave this screen: back would walk into the app on a locked phone.
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => {
      back.remove();
      setShowOverLockScreen(false);
    };
  }, []);

  const nothingRinging = alarms !== null && alarms.length === 0;
  useEffect(() => {
    if (!nothingRinging) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [nothingRinging]);

  const alarm = alarms?.[0];
  if (!alarm) return null;

  const more = (alarms?.length ?? 1) - 1;
  const busy = answering === alarm.notificationId;

  const answer = (action: ReminderAction) => {
    setAnswering(alarm.notificationId);
    void handleReminderAction(action, alarm.data)
      .then(() => {
        void qc.invalidateQueries({ queryKey: ['doses'] });
        void qc.invalidateQueries({ queryKey: qk.circle });
        void qc.invalidateQueries({ queryKey: qk.alerts });
      })
      // Nothing was stopped: let the person press again.
      .catch(() => setAnswering(null));
  };

  return (
    <Screen
      contentStyle={{ gap: 20, paddingTop: 40, alignItems: 'center' }}
      footer={
        <>
          <Button
            label={t('notif.takenLong')}
            variant="success"
            size="xl"
            icon="check-circle"
            disabled={busy}
            onPress={() => answer('taken')}
          />
          <Button
            label={t('notif.snoozeLong')}
            variant="secondary"
            size="xl"
            icon="alarm-snooze"
            disabled={busy}
            onPress={() => answer('snooze')}
          />
        </>
      }
    >
      <StatusBar style="dark" />
      <Halo icon="alarm" tint="sun" size={150} />
      <Text variant="headlineMedium" style={{ textAlign: 'center' }} accessibilityRole="header">
        {t('notif.title')}
      </Text>
      <Text variant="titleLarge">{formatTimeBn(alarm.dueAt)}</Text>
      <View style={{ alignSelf: 'stretch', gap: 12 }} accessibilityLiveRegion="assertive">
        {alarm.items.map((item) => {
          const names = medicineNames(item.medicine, item.medicineBn);
          return (
            <Card key={item.id} style={{ alignItems: 'center', gap: 2 }}>
              <Text variant="headlineMedium" style={{ textAlign: 'center' }}>
                {names.primary}
              </Text>
              {names.secondary ? <Text variant="bodyLarge">{names.secondary}</Text> : null}
              {item.profileName ? <Text variant="titleMedium">{item.profileName}</Text> : null}
            </Card>
          );
        })}
      </View>
      {more > 0 ? <Text variant="caption">{tCount(t, 'notif.moreWaiting', more)}</Text> : null}
    </Screen>
  );
}
