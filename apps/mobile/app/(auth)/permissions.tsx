import { requestRecordingPermissionsAsync } from 'expo-audio';
import { Camera } from 'expo-camera';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { type IconName } from '../../src/components/Icon';
import { Halo } from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { useT } from '../../src/i18n';
import { requestNotificationPermission } from '../../src/notifications/reminders';
import { colors, type TintName } from '../../src/theme/colors';
import { toBn } from '../../src/utils/bangla';
import { openAppSettings } from '../../src/utils/permissions';

interface Step {
  key: 'notifications' | 'camera' | 'microphone';
  icon: IconName;
  tint: TintName;
}
const STEPS: Step[] = [
  { key: 'notifications', icon: 'bell-ring-outline', tint: 'sun' },
  { key: 'camera', icon: 'camera-outline', tint: 'sky' },
  { key: 'microphone', icon: 'microphone-outline', tint: 'lilac' },
];

const TITLE = {
  notifications: 'auth.permissions.notifications',
  camera: 'auth.permissions.camera',
  microphone: 'auth.permissions.microphone',
} as const;
const WHY = {
  notifications: 'auth.permissions.notificationsWhy',
  camera: 'auth.permissions.cameraWhy',
  microphone: 'auth.permissions.microphoneWhy',
} as const;

/**
 * Sign-up step 4: permissions, one at a time with a plain-Bangla reason (design.md 6.11).
 * Location is asked later, only when the pharmacy search needs it. Battery setup (Screen 17) follows.
 */
export default function Permissions() {
  const t = useT();
  const [i, setI] = useState(0);
  const [granted, setGranted] = useState<Record<string, boolean>>({});
  // Denied for good ("don't ask again"): only Settings can turn it on now.
  const [blocked, setBlocked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const step = STEPS[i] as Step;

  const next = () => {
    if (i + 1 < STEPS.length) setI(i + 1);
    else router.replace('/battery-setup?first=1');
  };

  const allow = async () => {
    setBusy(true);
    try {
      let ok = false;
      let canAskAgain = true;
      if (step.key === 'notifications') {
        ok = Platform.OS === 'android' ? await requestNotificationPermission() : false;
      } else {
        const res =
          step.key === 'camera'
            ? await Camera.requestCameraPermissionsAsync()
            : await requestRecordingPermissionsAsync();
        ok = res.granted;
        canAskAgain = res.canAskAgain;
      }
      setGranted((g) => ({ ...g, [step.key]: ok }));
      setBlocked((b) => ({ ...b, [step.key]: !ok && !canAskAgain }));
    } catch {
      setGranted((g) => ({ ...g, [step.key]: false }));
    } finally {
      setBusy(false);
    }
  };

  const done = granted[step.key];

  return (
    <Screen
      contentStyle={{ gap: 22, paddingTop: 32, alignItems: 'stretch' }}
      footer={
        done ? (
          <Button label={t('auth.permissions.continue')} size="lg" onPress={next} />
        ) : (
          <>
            {blocked[step.key] ? (
              <Button
                label={t('common.openSettings')}
                size="lg"
                icon="cog-outline"
                onPress={() => void openAppSettings()}
              />
            ) : (
              <Button
                label={t('auth.permissions.allow')}
                size="lg"
                loading={busy}
                onPress={allow}
              />
            )}
            <Button label={t('auth.permissions.skip')} variant="ghost" onPress={next} />
          </>
        )
      }
    >
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View
          style={{ flexDirection: 'row', gap: 6 }}
          importantForAccessibility="no-hide-descendants"
        >
          {STEPS.map((s, n) => (
            <View
              key={s.key}
              style={{
                height: 8,
                width: n === i ? 28 : 8,
                borderRadius: 4,
                backgroundColor: n <= i ? colors.primary : colors.outline,
              }}
            />
          ))}
        </View>
        <Text variant="caption">
          {t('auth.permissions.stepOf', { n: toBn(i + 1), total: toBn(STEPS.length) })}
        </Text>
      </View>
      <View style={{ alignItems: 'center', gap: 16 }}>
        <View style={{ padding: 18, borderRadius: 999, backgroundColor: colors.tintMint }}>
          <Halo icon={step.icon} tint={step.tint} size={150} />
        </View>
        <Text variant="headlineMedium" style={{ textAlign: 'center' }} accessibilityRole="header">
          {t(TITLE[step.key])}
        </Text>
        <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
          {t(WHY[step.key])}
        </Text>
      </View>
      {done ? (
        <Text variant="titleMedium" style={{ textAlign: 'center', color: colors.taken }}>
          ✓ {t('auth.permissions.allowed')}
        </Text>
      ) : blocked[step.key] ? (
        <Text variant="bodyMedium" style={{ textAlign: 'center', color: colors.emergency }}>
          {t('auth.permissions.blocked')}
        </Text>
      ) : null}
    </Screen>
  );
}
