import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '../theme/colors';
import { motion } from '../theme/motion';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { formatTabBadge } from '../utils/orders';
import { shouldHideTabBar } from '../utils/routeGuards';
import type { TourTargetId } from '../data/guides';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { TourTarget } from './TourTarget';

/** The filled glyph for the active tab, when the icon set has one (home-variant-outline -> home-variant). */
function filled(name: IconName): IconName {
  const f = name.replace(/-outline$/, '');
  return (f in MaterialCommunityIcons.glyphMap ? f : name) as IconName;
}

/**
 * design.md tabs-with-icon: a light floating bar. White, with a hairline edge and a soft shadow; the
 * active tab is a quiet evergreen-tinted pill that glides to the tapped tab. Every item keeps a
 * visible label. Used for the 4 family tabs and the 3 pharmacy tabs.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const reduce = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const activeKey = state.routes[state.index]?.key ?? '';
  const target = layouts[activeKey];
  const x = useSharedValue(0);
  const w = useSharedValue(0);

  useEffect(() => {
    if (!target) return;
    if (reduce || w.value === 0) {
      x.value = target.x;
      w.value = target.width;
      return;
    }
    const cfg = { duration: motion.slide.duration, easing: motion.slide.easing };
    x.value = withDelay(motion.slide.delay, withTiming(target.x, cfg));
    w.value = withDelay(motion.slide.delay, withTiming(target.width, cfg));
  }, [target, reduce, x, w]);

  const pill = useAnimatedStyle(() => ({
    width: w.value,
    transform: [{ translateX: x.value }],
    opacity: w.value ? 1 : 0,
  }));

  const activeOptions = descriptors[activeKey]?.options as { tabBarHidden?: boolean } | undefined;
  if (shouldHideTabBar(activeOptions)) return null;

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) + 4 }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        <Animated.View pointerEvents="none" style={[styles.pill, pill]} />
        {state.routes.map((route, index) => {
          const options = descriptors[route.key]?.options;
          // A tab can be taken out of the bar (a phone locked to one family member).
          if ((options as { tabBarHidden?: boolean } | undefined)?.tabBarHidden) return null;
          const focused = state.index === index;
          const label = options?.title ?? route.name;
          const icon = ((options as { tabBarIconName?: IconName } | undefined)?.tabBarIconName ??
            'circle') as IconName;
          const badge = formatTabBadge(
            (options as { tabBarBadgeCount?: number } | undefined)?.tabBarBadgeCount,
          );
          const fg = focused ? colors.primary : colors.onSurfaceVariant;
          return (
            <TourTarget
              key={route.key}
              id={`tab.${route.name}` as TourTargetId}
              onGuidePress={() => navigateToTab(route.key)}
              style={{ flex: 1 }}
              onLayout={(e) => {
                const { x: lx, width } = e.nativeEvent.layout;
                setLayouts((prev) =>
                  prev[route.key]?.x === lx && prev[route.key]?.width === width
                    ? prev
                    : { ...prev, [route.key]: { x: lx, width } },
                );
              }}
            >
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={badge ? `${label} (${badge})` : label}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  const e = emitter.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !e.defaultPrevented) navigateToTab(route.key);
                }}
                style={styles.item}
              >
                <View style={styles.iconBox}>
                  <Icon name={focused ? filled(icon) : icon} size={22} color={fg} />
                  {badge ? (
                    <View style={styles.badge}>
                      <Text variant="labelSmall" style={styles.badgeText}>
                        {badge}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  variant="labelSmall"
                  numberOfLines={1}
                  style={{ color: fg, fontWeight: focused ? '600' : '500' }}
                >
                  {label}
                </Text>
              </Pressable>
            </TourTarget>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.background, paddingHorizontal: 16, paddingTop: 6 },
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 6,
    gap: 4,
    ...elevation.bar,
  },
  pill: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 0,
    borderRadius: radius.md,
    backgroundColor: colors.tintMint,
  },
  item: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  iconBox: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.onSecondary, fontSize: 10, lineHeight: 12 },
});
