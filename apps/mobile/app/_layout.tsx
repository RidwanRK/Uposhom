import '../global.css';
// Mock builds: the app's clock can be shifted for testing. First, so everything after sees it.
import '../src/dev/timeShift';
import '../src/i18n';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TourOverlay, TourStage } from '../src/components/TourOverlay';
import { GluestackUIProvider } from '../src/components/ui/gluestack-ui-provider';
import { TimeShiftPanel } from '../src/dev/TimeShiftPanel';
import { PaymentGateProvider } from '../src/hooks/usePaymentGate';
import {
  ALARM_MARKER,
  ensureChannel,
  findRingingAlarms,
  flushPendingActions,
  handleReminderAction,
  notifyAlarmsChanged,
  refreshReminders,
  type ReminderAction,
} from '../src/notifications/reminders';
import { setShowOverLockScreen } from '../src/notifications/doseAlarm';
import { getNotifee } from '../src/notifications/notifee';
import { registerPushToken } from '../src/notifications/push';
import { useSession } from '../src/store/session';
import { settingsHydrated, useSettings } from '../src/store/settings';
import { isPharmacyRouteAllowed } from '../src/utils/routeGuards';
import { colors } from '../src/theme/colors';
import { fontFiles } from '../src/theme/fontFiles';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000, refetchOnReconnect: true } },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  const hydrated = useSession((s) => s.hydrated);
  const hydrate = useSession((s) => s.hydrate);
  const token = useSession((s) => s.accessToken);
  const [ready, setReady] = useState(false);
  // The stored language must be applied before the first screen renders (no Bangla flash for
  // someone who chose English).
  const [settingsReady, setSettingsReady] = useState(settingsHydrated);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (settingsHydrated()) {
      setSettingsReady(true);
      return;
    }
    return useSettings.persist.onFinishHydration(() => setSettingsReady(true));
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && hydrated && settingsReady) {
      setReady(true);
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError, hydrated, settingsReady]);

  const showRingingAlarm = useAlarmScreen(ready);

  // Foreground notification events: an alarm going off, Taken / Snooze, or tapping the reminder.
  useEffect(() => {
    const n = getNotifee();
    if (!n) return;
    void ensureChannel();
    return n.default.onForegroundEvent(({ type, detail }) => {
      const data = detail.notification?.data as Record<string, unknown> | undefined;
      if (type === n.EventType.ACTION_PRESS) {
        const id = detail.pressAction?.id;
        if (id === 'taken' || id === 'snooze' || id === 'skip') {
          void handleReminderAction(id as ReminderAction, data).then(() =>
            queryClient.invalidateQueries({ queryKey: ['doses'] }),
          );
        }
      } else if (type === n.EventType.DELIVERED && data?.kind === ALARM_MARKER) {
        notifyAlarmsChanged();
        showRingingAlarm();
        void refreshReminders();
      } else if (type === n.EventType.PRESS) {
        // Only an alarm opens the alarm screen; a plain notification opens the app.
        if (data?.kind === ALARM_MARKER && data.mode !== 'notification') showRingingAlarm();
        else router.push('/');
      }
    });
  }, [showRingingAlarm]);

  // Tapping a push: an order opens that order (pharmacy), anything else the alerts inbox.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let remove: (() => void) | undefined;
    void import('expo-notifications').then((N) => {
      const sub = N.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as
          { type?: unknown; orderId?: unknown } | undefined;
        const pharmacy = useSession.getState().user?.role === 'PHARMACY_OWNER';
        if (data?.type === 'ORDER' && typeof data.orderId === 'string') {
          void queryClient.invalidateQueries({
            queryKey: [pharmacy ? 'pharmacyOrders' : 'orders'],
          });
          return router.push(
            pharmacy ? `/pharmacy-order/${data.orderId}` : `/orders/${data.orderId}`,
          );
        }
        router.push(pharmacy ? '/(pharmacy)/orders' : '/alerts');
      });
      remove = () => sub.remove();
    });
    return () => remove?.();
  }, []);

  // Signed in: register for push, and send any dose actions taken while offline.
  useEffect(() => {
    if (!token) return;
    void registerPushToken();
    void flushPendingActions();
  }, [token]);

  // Signed in (or opened signed in): set the alarms of everyone this phone rings for.
  const signedIn = !!token;
  useEffect(() => {
    if (signedIn) void refreshReminders();
  }, [signedIn]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void flushPendingActions().then(() => queryClient.invalidateQueries());
        void refreshReminders();
      }
    });
    return () => sub.remove();
  }, []);

  useAuthGate(ready);
  useMemberGate(ready);
  usePharmacyGate(ready);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <GluestackUIProvider>
          <QueryClientProvider client={queryClient}>
            <PaymentGateProvider>
              <StatusBar style="dark" />
              <TourStage>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.background },
                    animation: 'fade_from_bottom',
                  }}
                />
              </TourStage>
              <TimeShiftPanel />
              <TourOverlay />
            </PaymentGateProvider>
          </QueryClientProvider>
        </GluestackUIProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Opens the alarm screen whenever a dose alarm is ringing: the full-screen intent started the app,
 * it came back to the front, or the alarm went off while it was open. Returns the check to run.
 */
function useAlarmScreen(ready: boolean): () => void {
  const segments = useSegments() as string[];
  const onAlarm = useRef(false);
  onAlarm.current = segments[0] === 'alarm';
  const isReady = useRef(ready);
  isReady.current = ready;

  const show = useCallback(() => {
    if (!isReady.current) return;
    void findRingingAlarms().then((ringing) => {
      if (onAlarm.current) return;
      if (ringing.length) router.navigate('/alarm');
      // Opened by an alarm that is already answered: the rest of the app stays behind the lock.
      else setShowOverLockScreen(false);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    show();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && show());
    return () => sub.remove();
  }, [ready, show]);

  return show;
}

/**
 * Signed-out users are always sent to sign-in (a phone that has signed in before) or to the
 * start (choose family or pharmacy), whatever screen they were on.
 */
function useAuthGate(ready: boolean) {
  const token = useSession((s) => s.accessToken);
  const saved = useSession((s) => s.savedAccount);
  const segments = useSegments();
  useEffect(() => {
    if (!ready) return;
    // A ringing alarm can be answered whoever is signed in; afterwards the gate applies again.
    const open = segments[0] === '(auth)' || (segments[0] as string) === 'alarm';
    if (!token && !open) router.replace(saved ? '/(auth)/sign-in' : '/(auth)/account-type');
  }, [ready, token, saved, segments]);
}

/**
 * Screens a family member's own phone may open: its medicines, vault and services, nothing that
 * manages the family or spends the admin's money (scans, voice, symptom checks).
 */
const MEMBER_ALLOWED = new Set([
  '(auth)',
  'alarm',
  'legal',
  'battery-setup',
  'reminder-style',
  'report',
  'insights',
]);
const MEMBER_ALLOWED_TABS = new Set(['index', 'schedule', 'vault', 'explore']);

/**
 * A member's phone (role FAMILY_MEMBER) is sent back to Home from anything else, whether reached
 * by a link, a notification or the back stack. The server refuses those calls anyway; this keeps
 * the member from landing on a screen that cannot load.
 */
function useMemberGate(ready: boolean) {
  const member = useSession((s) => s.user?.role === 'FAMILY_MEMBER');
  const token = useSession((s) => s.accessToken);
  const segments = useSegments() as string[];
  useEffect(() => {
    if (!ready || !member || !token) return;
    const [first, second] = segments;
    if (first === undefined || MEMBER_ALLOWED.has(first)) return;
    if (first === '(tabs)' && (second === undefined || MEMBER_ALLOWED_TABS.has(second))) return;
    router.replace('/(tabs)');
  }, [ready, member, token, segments]);
}

/**
 * A Pharmacy account (role PHARMACY_OWNER) is sent back to its Dashboard from any family-only
 * screen, whether reached by a deep link, notification or back stack.
 */
function usePharmacyGate(ready: boolean) {
  const pharmacy = useSession((s) => s.user?.role === 'PHARMACY_OWNER');
  const token = useSession((s) => s.accessToken);
  const segments = useSegments() as string[];
  useEffect(() => {
    if (!ready || !pharmacy || !token) return;
    if (segments[0] === 'alarm' || isPharmacyRouteAllowed(segments)) return;
    router.replace('/(pharmacy)/dashboard');
  }, [ready, pharmacy, token, segments]);
}
