import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, View } from 'react-native';
import { colors, themedStyles } from '../theme/colors';
import { MIN_TOUCH, elevation } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/**
 * Floating bottom bar. The active tab is a lime pill with an ink icon and label; the others are
 * quiet. Every item keeps a visible label (design.md section 5). Used for the 4 family tabs and
 * the 3 pharmacy tabs.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  useTheme();
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const options = descriptors[route.key]?.options;
          const focused = state.index === index;
          const label = options?.title ?? route.name;
          const icon = ((options as { tabBarIconName?: IconName } | undefined)?.tabBarIconName ??
            'circle') as IconName;
          const fg = focused ? colors.onPrimary : colors.onSurfaceVariant;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                const e = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !e.defaultPrevented) navigateToTab(route.key);
              }}
              style={[styles.item, focused && styles.itemOn]}
            >
              <Icon name={icon} size={24} color={fg} />
              <Text
                variant="caption"
                numberOfLines={1}
                style={{ color: fg, fontWeight: focused ? '700' : '500' }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { backgroundColor: 'transparent', paddingHorizontal: 16, paddingTop: 6 },
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineSoft,
    borderRadius: 34,
    padding: 6,
    gap: 4,
    ...elevation.bar,
  },
  item: {
    flex: 1,
    minHeight: MIN_TOUCH + 4,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingHorizontal: 4,
  },
  itemOn: { backgroundColor: colors.primary },
}));
