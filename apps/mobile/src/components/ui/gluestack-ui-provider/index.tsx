import React, { useEffect } from 'react';
import { View, type ViewProps } from 'react-native';
import { OverlayProvider } from '@gluestack-ui/core/overlay/creator';
import { ToastProvider } from '@gluestack-ui/core/toast/creator';
import { useColorScheme } from 'nativewind';

/**
 * gluestack-ui root: portals for sheets and dialogs (OverlayProvider) and toasts (ToastProvider).
 * Uposhom has one light, high-contrast theme (design.md section 8), so the colour scheme is pinned to
 * light and the colours come from tailwind.config.js, which maps them onto colorTokens.js.
 */
export function GluestackUIProvider({
  children,
  style,
}: {
  children?: React.ReactNode;
  style?: ViewProps['style'];
}) {
  const { setColorScheme } = useColorScheme();
  useEffect(() => {
    setColorScheme('light');
  }, [setColorScheme]);

  return (
    <View style={[{ flex: 1, height: '100%', width: '100%' }, style]}>
      <OverlayProvider>
        <ToastProvider>{children}</ToastProvider>
      </OverlayProvider>
    </View>
  );
}
