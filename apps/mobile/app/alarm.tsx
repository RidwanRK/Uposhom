import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, View } from 'react-native';
import { Button } from '../src/components/Button';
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
 * The ringing medicine alarm, over the lock screen if need be. The sound belongs to the notification
 * and stops when it is answered. Medicines due together are answered one at a time, so nothing is
 * recorded as taken that the person has not seen.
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

  const names = medicineNames(alarm.dose.medicine, alarm.dose.medicineBn);
  const more = (alarms?.length ?? 1) - 1;
  const busy = answering === alarm.dose.id;

  const answer = (action: ReminderAction) => {
    setAnswering(alarm.dose.id);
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
      <Halo icon="alarm" tint="sun" size={150} />
      <Text variant="headlineMedium" style={{ textAlign: 'center' }} accessibilityRole="header">
        {t('notif.title')}
      </Text>
      <Text variant="titleLarge">{formatTimeBn(alarm.dose.dueAt)}</Text>
      <View style={{ alignItems: 'center', gap: 4 }} accessibilityLiveRegion="assertive">
        <Text variant="headlineLarge" style={{ textAlign: 'center' }}>
          {names.primary}
        </Text>
        {names.secondary ? <Text variant="bodyLarge">{names.secondary}</Text> : null}
        {alarm.profileName ? <Text variant="titleMedium">{alarm.profileName}</Text> : null}
      </View>
      {more > 0 ? <Text variant="caption">{tCount(t, 'notif.moreWaiting', more)}</Text> : null}
    </Screen>
  );
}
