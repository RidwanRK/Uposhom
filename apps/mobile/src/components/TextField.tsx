import { useState, type ReactNode } from 'react';
import type { TextInputProps } from 'react-native';
import { useSettings, TEXT_SCALE_LARGE } from '../store/settings';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import {
  FormControl,
  FormControlError,
  FormControlHelper,
  FormControlLabel,
} from './ui/form-control';
import { Input, InputField, InputSlot } from './ui/input';

interface Props extends TextInputProps {
  label?: string;
  error?: string | null;
  hint?: string;
  /** Leading icon, e.g. 'magnify' for a search box (which is then pill-shaped). */
  icon?: IconName;
  /** Something at the end of the box, e.g. a clear button. */
  trailing?: ReactNode;
  /** A 48dp box, for a search field above a dense list. */
  compact?: boolean;
}

type FocusEvent = Parameters<NonNullable<TextInputProps['onFocus']>>[0];

/**
 * Labelled input built on gluestack-ui FormControl + Input (src/components/ui). 56dp tall, a green
 * ring while typing and a red one with a message on error. Labels, hints and errors use the app's
 * Text so Bangla never clips, and the text grows with the larger-text setting.
 */
export function TextField({
  label,
  error,
  hint,
  icon,
  trailing,
  compact,
  style,
  multiline,
  onFocus,
  onBlur,
  editable,
  ...rest
}: Props) {
  const large = useSettings((s) => s.largeText);
  const [focused, setFocused] = useState(false);
  const boxHeight = compact ? 48 : MIN_TOUCH;
  const size = 14 * (large ? TEXT_SCALE_LARGE : 1);
  return (
    <FormControl isInvalid={!!error} isDisabled={editable === false} style={{ gap: 6 }}>
      {label ? (
        <FormControlLabel style={{ marginBottom: 0 }}>
          <Text variant="titleMedium">{label}</Text>
        </FormControlLabel>
      ) : null}
      <Input
        shape={icon ? 'pill' : 'rounded'}
        multiline={!!multiline}
        style={compact ? { minHeight: boxHeight } : undefined}
      >
        {icon ? (
          <InputSlot style={multiline ? { paddingTop: 14, alignSelf: 'flex-start' } : null}>
            <Icon name={icon} size={24} color={focused ? 'primary' : 'onSurfaceVariant'} />
          </InputSlot>
        ) : null}
        <InputField
          accessibilityLabel={label}
          placeholderTextColor={colors.onSurfaceVariant}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(e: FocusEvent) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e: FocusEvent) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
          style={[
            {
              fontSize: size,
              lineHeight: size * 1.4,
              includeFontPadding: false,
              minHeight: multiline ? 108 : boxHeight - 4,
              color: colors.onSurface,
            },
            style,
          ]}
        />
        {trailing ? <InputSlot style={{ paddingRight: 4 }}>{trailing}</InputSlot> : null}
      </Input>
      {error ? (
        <FormControlError style={{ marginTop: 0, alignItems: 'flex-start', gap: 6 }}>
          <Icon name="alert-circle" size={20} color="emergency" />
          <Text
            variant="bodyMedium"
            style={{ color: colors.emergency, flex: 1 }}
            accessibilityLiveRegion="polite"
          >
            {error}
          </Text>
        </FormControlError>
      ) : hint ? (
        <FormControlHelper style={{ marginTop: 0 }}>
          <Text variant="caption">{hint}</Text>
        </FormControlHelper>
      ) : null}
    </FormControl>
  );
}
