import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router';
import { api } from '../../src/api/endpoints';
import { TabBar } from '../../src/components/TabBar';
import { qk } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';

/**
 * Pharmacy account: its own 4-tab bar (Dashboard, Orders, Stock, Store profile). The plan screen
 * is not a tab: the dashboard and Settings open it.
 */
export default function PharmacyLayout() {
  const t = useT();
  const { data } = useQuery({
    queryKey: qk.pharmacyOrders,
    queryFn: () => api.pharmacyOrders.list(),
    refetchInterval: 30_000,
  });
  const waitingCount = (data?.orders ?? []).filter((o) => o.status === 'REQUESTED').length;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'fade' }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t('pharmacy.tabs.dashboard'),
          ...({ tabBarIconName: 'view-dashboard-outline' } as object),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: t('pharmacy.tabs.orders'),
          ...({ tabBarIconName: 'clipboard-text-outline', tabBarBadgeCount: waitingCount } as object),
        }}
      />
      <Tabs.Screen
        name="stock"
        options={{
          title: t('pharmacy.tabs.stock'),
          ...({ tabBarIconName: 'package-variant-closed' } as object),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('pharmacy.tabs.profile'),
          ...({ tabBarIconName: 'store-outline' } as object),
        }}
      />
      <Tabs.Screen
        name="subscription"
        options={{ title: t('pharmacy.tabs.subscription'), ...({ tabBarHidden: true } as object) }}
      />
    </Tabs>
  );
}
