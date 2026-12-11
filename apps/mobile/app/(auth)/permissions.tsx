import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { Camera } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { type IconName } from '../../src/components/Icon';
import { Halo } from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { useT } from '../../src/i18n';
import {
  getReminderHealth,
  requestNotificationPermission,
} from '../../src/notifications/reminders';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { colors, type TintName } from '../../src/theme/colors';
import { toBn } from '../../src/utils/bangla';
import { onboardingPlanForRole } from '../../src/utils/onboarding';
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

/** The permissions this phone has already given, so they are never asked for again. */
async function alreadyGranted(): Promise<Set<Step['key']>> {
  const have = new Set<Step['key']>();
  const checks: Array<[Step['key'], () => Promise<boolean>]> = [
    ['notifications', async () => (await getReminderHealth()).notifications],
    ['camera', async () => (await Camera.getCameraPermissionsAsync()).granted],
    ['microphone', async () => (await getRecordingPermissionsAsync()).granted],
  ];
  await Promise.all(
    checks.map(async ([key, check]) => {
      if (await check().catch(() => false)) have.add(key);
    }),
  );
  return have;
}

/** How long the "Allowed" tick shows before the next step opens by itself. */
const ADVANCE_MS = 600;

/**
 * Sign-up step 4: permissions, one at a time with a plain-Bangla reason (design.md 6.11).
 * Location is asked later, only when the pharmacy search needs it. Battery setup (Screen 17) follows.
 * A permission the phone already has is not shown, and once "Allow" is granted the next step opens
 * by itself: no second "Continue" tap.
 */
export default function Permissions() {
  const t = useT();
  const role = useSession((s) => s.user?.role);
  const setOnboarded = useSession((s) => s.setOnboarded);
  const plan = onboardingPlanForRole(role);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [i, setI] = useState(0);
  const [granted, setGranted] = useState<Record<string, boolean>>({});
  // Denied for good ("don't ask again"): only Settings can turn it on now.
  const [blocked, setBlocked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishPermissions = async () => {
    if (plan.needsBatterySetup) {
      // Asked once per phone, right after the permissions and before the battery setup.
      const asked = useSettings.getState().reminderStyleChosen;
      router.replace(asked ? '/battery-setup?first=1' : '/reminder-style');
    } else {
      await setOnboarded(true);
      router.replace('/');
    }
  };

  useEffect(() => {
    let alive = true;
    const allowed = new Set(plan.permissions);
    void alreadyGranted().then((have) => {
      if (!alive) return;
      const left = STEPS.filter((s) => allowed.has(s.key) && !have.has(s.key));
      if (left.length === 0) void finishPermissions();
      else setSteps(left);
    });
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [role]);

  if (!steps) return null;
  const step = steps[i] as Step;

  const next = () => {
    if (i + 1 < steps.length) setI(i + 1);
    else void finishPermissions();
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
      if (ok) timer.current = setTimeout(next, ADVANCE_MS);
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
        done ? null : (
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
          {steps.map((s, n) => (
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
          {t('auth.permissions.stepOf', { n: toBn(i + 1), total: toBn(steps.length) })}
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
          {t(
            step.key === 'notifications' && role === 'PHARMACY_OWNER'
              ? 'auth.permissions.notificationsWhyPharmacy'
              : WHY[step.key],
          )}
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
