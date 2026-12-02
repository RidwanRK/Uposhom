import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { MIN_TOUCH, elevation } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/**
 * Floating green bottom bar. The active tab is a white pill with green text; every item keeps a
 * visible label (design.md section 5). Used for the 4 family tabs and the 3 pharmacy tabs.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const options = descriptors[route.key]?.options;
          // A tab can be taken out of the bar (a phone locked to one family member).
          if ((options as { tabBarHidden?: boolean } | undefined)?.tabBarHidden) return null;
          const focused = state.index === index;
          const label = options?.title ?? route.name;
          const icon = ((options as { tabBarIconName?: IconName } | undefined)?.tabBarIconName ??
            'circle') as IconName;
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
              <Icon name={icon} size={24} color={focused ? colors.primary : colors.onPrimary} />
              <Text
                variant="caption"
                numberOfLines={1}
                style={{
                  color: focused ? colors.primary : colors.onPrimary,
                  fontWeight: focused ? '700' : '500',
                }}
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

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.background, paddingHorizontal: 14, paddingTop: 6 },
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderRadius: 30,
    padding: 6,
    gap: 4,
    ...elevation.bar,
  },
  item: {
    flex: 1,
    minHeight: MIN_TOUCH + 4,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingHorizontal: 4,
  },
  itemOn: { backgroundColor: colors.surface },
});
