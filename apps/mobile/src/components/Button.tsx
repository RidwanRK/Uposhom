import type { StyleProp, ViewStyle } from 'react-native';
import { useSettings, TEXT_SCALE_LARGE } from '../store/settings';
import { colors } from '../theme/colors';
import { Icon, type IconName } from './Icon';
import { Button as GButton, ButtonSpinner, ButtonText } from './ui/button';

type Variant = 'primary' | 'secondary' | 'tonal' | 'danger' | 'success' | 'ghost' | 'light';
type GVariant = 'primary' | 'outline' | 'tonal' | 'danger' | 'success' | 'ghost' | 'light';

/** 'secondary' is the white button with a green outline. */
const TO_GLUESTACK: Record<Variant, GVariant> = {
  primary: 'primary',
  secondary: 'outline',
  tonal: 'tonal',
  danger: 'danger',
  success: 'success',
  ghost: 'ghost',
  light: 'light',
};

/** Icon and spinner colour per variant (the label colour lives in the gluestack button styles). */
const FG: Record<GVariant | 'disabled', string> = {
  primary: colors.onPrimary,
  outline: colors.primary,
  tonal: colors.onPrimaryContainer,
  danger: colors.onError,
  success: colors.onPrimary,
  ghost: colors.primary,
  light: colors.primary,
  disabled: colors.onSurfaceVariant,
};

const LABEL = { md: [16, 23], lg: [17, 24], xl: [18, 26] } as const;

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  /** md is 56dp (every button), lg 64dp for a screen's main action, xl 72dp for emergencies. */
  size?: 'md' | 'lg' | 'xl';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Stretch to the parent's width (default). */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

/**
 * The app's button: a gluestack-ui Button styled for Uposhom (src/components/ui/button). Pill shaped,
 * at least 56dp tall (design.md section 4); the label grows with the larger-text setting and wraps
 * instead of being cut off.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading,
  disabled,
  fullWidth = true,
  style,
  accessibilityHint,
}: Props) {
  const large = useSettings((s) => s.largeText);
  const inactive = !!disabled || !!loading;
  const g: GVariant | 'disabled' = disabled && !loading ? 'disabled' : TO_GLUESTACK[variant];
  const fg = FG[g];
  const [fontSize, lineHeight] = LABEL[size];
  const scale = large ? TEXT_SCALE_LARGE : 1;
  return (
    <GButton
      variant={g}
      size={size}
      onPress={onPress}
      isDisabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      android_ripple={
        variant === 'ghost' || variant === 'secondary' || variant === 'light'
          ? { color: 'rgba(19,107,88,0.12)' }
          : { color: 'rgba(255,255,255,0.25)' }
      }
      style={[fullWidth ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }, style]}
    >
      {loading ? (
        <ButtonSpinner color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === 'md' ? 22 : 24} color={fg} /> : null}
          <ButtonText
            style={{
              fontSize: fontSize * scale,
              lineHeight: lineHeight * scale,
              includeFontPadding: false,
            }}
          >
            {label}
          </ButtonText>
        </>
      )}
    </GButton>
  );
}
