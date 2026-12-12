import { Tabs } from 'expo-router';
import { TabBar } from '../../src/components/TabBar';
import { TopBar } from '../../src/components/TopBar';
import { useT } from '../../src/i18n';

/**
 * The 4-tab family navigation: Home (today at a glance), Schedule (every dose, any day), Vault and
 * Explore. The family list is a screen of its own, opened from the profile dropdown and the menu.
 */
export default function TabsLayout() {
  const t = useT();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ header: () => <TopBar />, animation: 'fade' }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          // The bar's wavy edge opens onto the sky of the full-width day box below it.
          header: () => <TopBar sky />,
          ...({ tabBarIconName: 'home-variant-outline' } as object),
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: t('tabs.schedule'),
          ...({ tabBarIconName: 'calendar-clock-outline' } as object),
        }}
      />
      <Tabs.Screen
        name="vault"
        options={{
          title: t('tabs.vault'),
          ...({ tabBarIconName: 'folder-heart-outline' } as object),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{ title: t('tabs.explore'), ...({ tabBarIconName: 'pill' } as object) }}
      />
    </Tabs>
  );
}
