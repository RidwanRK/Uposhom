import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSettings, TEXT_SCALE_LARGE } from '../store/settings';
import { colors } from '../theme/colors';
import { Icon, type IconName } from './Icon';
import { flexOf, usePressScale } from './Motion';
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
  tonal: colors.onTintMint,
  danger: colors.onEmergency,
  success: colors.onTaken,
  ghost: colors.primary,
  light: colors.primary,
  disabled: colors.onSurfaceVariant,
};

/** label-lg (14/20) for every button; the screen's main action and emergencies step up. */
const LABEL = { md: [14, 20], lg: [15, 22], xl: [17, 26] } as const;

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  /** md is 56dp (every button), lg 60dp for a screen's main action, xl 72dp for emergencies. */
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
 * The app's button: a gluestack-ui Button styled for Uposhom (src/components/ui/button). A 14dp
 * rounded rectangle at least 56dp tall with the design.md spring press (scale 0.96); the label grows with the
 * larger-text setting and wraps instead of being cut off.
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
  const press = usePressScale(!inactive);
  return (
    <Animated.View
      style={[press.style, fullWidth ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }, flexOf(style)]}
    >
    <GButton
      variant={g}
      size={size}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      isDisabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      android_ripple={
        variant === 'ghost' || variant === 'secondary' || variant === 'light'
          ? { color: 'rgba(31,74,61,0.10)' }
          : { color: 'rgba(255,255,255,0.25)' }
      }
      style={[{ alignSelf: 'stretch' }, style, { flex: undefined }]}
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
    </Animated.View>
  );
}
