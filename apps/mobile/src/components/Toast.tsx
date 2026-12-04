import { useCallback } from 'react';
import { View } from 'react-native';
import { colors } from '../theme/colors';
import { elevation, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Toast, useToast } from './ui/toast';

type Tone = 'success' | 'info' | 'error';

const TONES: Record<Tone, { bg: string; fg: string; icon: IconName }> = {
  success: { bg: colors.onBackground, fg: colors.surfaceContainerLowest, icon: 'check-circle' },
  info: { bg: colors.onBackground, fg: colors.surfaceContainerLowest, icon: 'information' },
  error: { bg: colors.emergency, fg: colors.onEmergency, icon: 'alert-circle' },
};

/** The icon carries the state on the dark snackbar (design.md undo snackbar). */
const ICON_FG: Record<Tone, string> = {
  success: colors.takenSoft,
  info: colors.tintSun,
  error: colors.onEmergency,
};

/**
 * A short message that slides in at the top and goes away by itself ("Saved", "Sent"), built on
 * gluestack-ui Toast. Screen readers announce it. Use it for results the person does not have to act
 * on; anything they must read or fix stays on the screen as a Banner.
 */
export function useNotify() {
  const toast = useToast();
  return useCallback(
    (text: string, tone: Tone = 'success') => {
      const c = TONES[tone];
      toast.show({
        placement: 'top',
        duration: 3500,
        render: ({ id }) => (
          <Toast
            nativeID={`toast-${id}`}
            style={{
              backgroundColor: c.bg,
              borderRadius: radius.pill,
              marginHorizontal: 20,
              paddingVertical: 12,
              paddingHorizontal: 18,
              ...elevation.raised,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name={c.icon} size={24} color={ICON_FG[tone]} />
              <Text
                variant="bodyMedium"
                style={{ color: c.fg, flex: 1, fontWeight: '600' }}
                accessibilityLiveRegion="polite"
              >
                {text}
              </Text>
            </View>
          </Toast>
        ),
      });
    },
    [toast],
  );
}
