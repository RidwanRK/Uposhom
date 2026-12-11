import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Icon, type IconName } from '../src/components/Icon';
import { Screen } from '../src/components/Screen';
import { Text } from '../src/components/Text';
import { Pressable } from '../src/components/ui/pressable';
import { useT } from '../src/i18n';
import { refreshReminders } from '../src/notifications/reminders';
import { useSettings, type ReminderStyle } from '../src/store/settings';
import { colors } from '../src/theme/colors';

/**
 * First-run step after the permissions: does a medicine reminder ring like an alarm, or arrive as a
 * normal notification. Asked once per phone; Settings changes it any time.
 */
export default function ReminderStyleScreen() {
  const t = useT();
  const setReminderStyle = useSettings((s) => s.setReminderStyle);
  const [style, setStyle] = useState<ReminderStyle>('alarm');

  const options: { value: ReminderStyle; icon: IconName; title: string; body: string }[] = [
    {
      value: 'alarm',
      icon: 'alarm-light-outline',
      title: t('reminderStyle.alarmTitle'),
      body: t('reminderStyle.alarmBody'),
    },
    {
      value: 'notification',
      icon: 'bell-outline',
      title: t('reminderStyle.notificationTitle'),
      body: t('reminderStyle.notificationBody'),
    },
  ];

  return (
    <Screen
      contentStyle={{ gap: 16, paddingTop: 32 }}
      footer={
        <Button
          label={t('auth.permissions.continue')}
          size="lg"
          onPress={() => {
            setReminderStyle(style);
            void refreshReminders();
            router.replace('/battery-setup?first=1');
          }}
        />
      }
    >
      <Text variant="headlineMedium" accessibilityRole="header">
        {t('reminderStyle.title')}
      </Text>
      {options.map((o) => {
        const chosen = o.value === style;
        return (
          <Pressable
            key={o.value}
            onPress={() => setStyle(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: chosen }}
          >
            <Card
              tone={chosen ? 'mint' : 'surface'}
              borderColor={chosen ? colors.primary : undefined}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}
            >
              <Icon name={o.icon} size={32} color={chosen ? 'primary' : 'onSurfaceVariant'} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleMedium">{o.title}</Text>
                <Text variant="bodyMedium">{o.body}</Text>
              </View>
              <Icon
                name={chosen ? 'radiobox-marked' : 'radiobox-blank'}
                size={26}
                color={chosen ? 'primary' : 'onSurfaceVariant'}
              />
            </Card>
          </Pressable>
        );
      })}
      <Text variant="bodyMedium">{t('reminderStyle.together')}</Text>
      <Text variant="caption">{t('reminderStyle.later')}</Text>
    </Screen>
  );
}
