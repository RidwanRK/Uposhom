import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { elevation } from '../theme/spacing';

/**
 * The bar that holds a screen's main action, pinned to the bottom edge in reach of the thumb. It sits
 * above the system navigation bar and rises with the keyboard, so "Continue" or "Save" is never
 * scrolled away or hidden while typing.
 *
 * Put the main action first and full width; a second, quieter action (Cancel, Skip) goes under it.
 * A line of context (an error, what happens next) can go above the buttons.
 */
export function ActionBar({
  children,
  inset = true,
}: {
  children: ReactNode;
  /** Pad for the system navigation bar. Off inside tab screens, where the tab bar already does. */
  inset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: inset ? Math.max(insets.bottom, 8) + 8 : 12,
          gap: 8,
          borderTopWidth: 1,
          borderTopColor: colors.outlineSoft,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
        },
        elevation.bar,
      ]}
    >
      {children}
    </View>
  );
}
