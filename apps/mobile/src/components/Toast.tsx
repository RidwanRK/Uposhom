import { useCallback } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { elevation, radius } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Toast, useToast } from './ui/toast';

type Tone = 'success' | 'info' | 'error';

/**
 * Light card, coloured edge and a filled round icon: the tick reads as "done" at a glance, and the
 * words beside it say what was done.
 */
const TONES: Record<Tone, { edge: string; well: string; icon: IconName; iconFg: string }> = {
  success: { edge: colors.taken, well: colors.taken, icon: 'check-bold', iconFg: colors.onTaken },
  info: {
    edge: colors.primary,
    well: colors.tintMint,
    icon: 'information-variant',
    iconFg: colors.primary,
  },
  error: {
    edge: colors.emergency,
    well: colors.emergency,
    icon: 'alert',
    iconFg: colors.onEmergency,
  },
};

/**
 * A short message that slides in at the top and goes away by itself ("Saved", "Sent"), built on
 * gluestack-ui Toast. Screen readers announce it. Use it for results the person does not have to act
 * on; anything they must read or fix stays on the screen as a Banner.
 *
 * The text shrinks to fit (flexShrink) rather than flex: 1. The toast sizes to its content, so a
 * flex: 1 text had no width to grow into and vanished, leaving a dark pill with only a tick.
 */
export function useNotify() {
  const toast = useToast();
  const insets = useSafeAreaInsets();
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
              marginTop: insets.top + 8,
              marginHorizontal: 16,
              maxWidth: 480,
              alignSelf: 'center',
              backgroundColor: colors.surfaceContainerLowest,
              borderRadius: radius.lg,
              borderWidth: 1,
              borderColor: colors.outlineVariant,
              borderLeftWidth: 5,
              borderLeftColor: c.edge,
              paddingVertical: 10,
              paddingLeft: 12,
              paddingRight: 16,
              ...elevation.raised,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: c.well,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={c.icon} size={20} color={c.iconFg} />
              </View>
              <Text
                variant="bodyLarge"
                color="onSurface"
                style={{ flexShrink: 1, fontWeight: '600' }}
                accessibilityLiveRegion="polite"
              >
                {text}
              </Text>
            </View>
          </Toast>
        ),
      });
    },
    [toast, insets.top],
  );
}
