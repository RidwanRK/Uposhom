import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, themed } from '../theme/colors';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'tonal' | 'danger' | 'success' | 'ghost' | 'light';

type VariantStyle = { bg: string; fg: string; border?: string };

const STYLES: Record<Variant, VariantStyle> = themed(() => ({
  /** The one loud action on a screen: solid lime, ink label. */
  primary: { bg: colors.primary, fg: colors.onPrimary },
  /** Outlined, no fill: sits on a card or the page. */
  secondary: { bg: 'transparent', fg: colors.onSurface, border: colors.outline },
  tonal: { bg: colors.primaryContainer, fg: colors.onPrimaryContainer },
  danger: { bg: colors.emergency, fg: colors.onError },
  success: { bg: colors.taken, fg: colors.onTaken },
  ghost: { bg: 'transparent', fg: colors.accent },
  /** The inverse pill: white on night, ink on light. */
  light: { bg: colors.inverseSurface, fg: colors.onInverseSurface },
}));

/** A disabled button stays readable: a flat chip with muted text, never a faded colour. */
const DISABLED: VariantStyle = themed(() => ({
  bg: colors.surfaceVariant,
  fg: colors.onSurfaceVariant,
  border: colors.outlineSoft,
}));

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Stretch to the parent's width (default). */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

/**
 * Pill-shaped button, minimum 56dp tall (design.md section 4).
 *
 * The style is a plain array, never a `style={({ pressed }) => ...}` function: with NativeWind's
 * JSX transform, Pressable is wrapped by react-native-css-interop, which can drop a style function,
 * and the button then lost its background. The pressed state is tracked here instead.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  fullWidth = true,
  style,
  accessibilityHint,
}: Props) {
  useTheme();
  const [pressed, setPressed] = useState(false);
  const off = !!disabled && !loading;
  const s = off ? DISABLED : STYLES[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      android_ripple={{ color: 'rgba(0,0,0,0.12)' }}
      style={[
        styles.base,
        {
          backgroundColor: s.bg,
          borderColor: s.border ?? 'transparent',
          borderWidth: s.border ? 1.5 : 0,
        },
        !fullWidth && styles.inline,
        pressed && !inactive && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={s.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={22} color={s.fg} /> : null}
          <Text
            variant="labelLarge"
            style={{ color: s.fg, flexShrink: 1, textAlign: 'center', fontSize: 16 }}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inline: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.98 }] },
});
