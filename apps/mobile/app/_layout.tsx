import '../global.css';
// Mock builds: the app's clock can be shifted for testing. First, so everything after sees it.
import '../src/dev/timeShift';
import '../src/i18n';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GluestackUIProvider } from '../src/components/ui/gluestack-ui-provider';
import { TimeShiftPanel } from '../src/dev/TimeShiftPanel';
import { PaymentGateProvider } from '../src/hooks/usePaymentGate';
import {
  ensureChannel,
  flushPendingActions,
  handleReminderAction,
  type ReminderAction,
} from '../src/notifications/reminders';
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

  // Foreground notification presses (Taken / Snooze / Skip, or tapping the reminder).
  useEffect(() => {
    const n = getNotifee();
    if (!n) return;
    void ensureChannel();
    return n.default.onForegroundEvent(({ type, detail }) => {
      if (type === n.EventType.ACTION_PRESS) {
        const id = detail.pressAction?.id;
        if (id === 'taken' || id === 'snooze' || id === 'skip') {
          void handleReminderAction(
            id as ReminderAction,
            detail.notification?.data as Record<string, unknown> | undefined,
          ).then(() => queryClient.invalidateQueries({ queryKey: ['doses'] }));
        }
      } else if (type === n.EventType.PRESS) {
        router.push('/');
      }
    });
  }, []);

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

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void flushPendingActions().then(() => queryClient.invalidateQueries());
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
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.background },
                  animation: 'fade_from_bottom',
                }}
              />
              <TimeShiftPanel />
            </PaymentGateProvider>
          </QueryClientProvider>
        </GluestackUIProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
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
    const inAuth = segments[0] === '(auth)';
    if (!token && !inAuth) router.replace(saved ? '/(auth)/sign-in' : '/(auth)/account-type');
  }, [ready, token, saved, segments]);
}

/**
 * Screens a family member's own phone may open: its medicines, vault and services, nothing that
 * manages the family or spends the admin's money (scans, voice, symptom checks).
 */
const MEMBER_ALLOWED = new Set(['(auth)', 'legal', 'battery-setup', 'report', 'insights']);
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
    if (isPharmacyRouteAllowed(segments)) return;
    router.replace('/(pharmacy)/dashboard');
  }, [ready, pharmacy, token, segments]);
}
