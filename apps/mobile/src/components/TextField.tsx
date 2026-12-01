import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { colors, themedStyles } from '../theme/colors';
import { fonts } from '../theme/typography';
import { MIN_TOUCH, radius } from '../theme/spacing';
import { useSettings, TEXT_SCALE_LARGE } from '../store/settings';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useTheme } from '../theme/useTheme';

interface Props extends TextInputProps {
  label?: string;
  error?: string | null;
  hint?: string;
  /** Leading icon, e.g. 'magnify' for a search box (which is then pill-shaped). */
  icon?: IconName;
}

/** Rounded input with a green ring while typing and a red one on error. 56dp tall. */
export function TextField({
  label,
  error,
  hint,
  icon,
  style,
  multiline,
  onFocus,
  onBlur,
  ...rest
}: Props) {
  useTheme();
  const large = useSettings((s) => s.largeText);
  const [focused, setFocused] = useState(false);
  const size = 16 * (large ? TEXT_SCALE_LARGE : 1);
  const borderColor = error ? colors.emergency : focused ? colors.accent : colors.outline;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text variant="titleMedium">{label}</Text> : null}
      <View
        style={[
          styles.box,
          {
            borderColor,
            borderWidth: focused || error ? 2 : 1.5,
            minHeight: multiline ? 112 : MIN_TOUCH,
            alignItems: multiline ? 'flex-start' : 'center',
            borderRadius: icon ? radius.pill : radius.md,
            paddingLeft: icon ? 16 : 0,
          },
        ]}
      >
        {icon ? (
          <View style={multiline ? { paddingTop: 14 } : null}>
            <Icon name={icon} size={24} color={focused ? 'accent' : 'onSurfaceVariant'} />
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
          style={[
            styles.input,
            {
              fontSize: size,
              lineHeight: size * 1.4,
              minHeight: multiline ? 108 : MIN_TOUCH - 4,
            },
            style,
          ]}
        />
      </View>
      {error ? (
        <Text
          variant="bodyMedium"
          style={{ color: colors.emergency }}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption">{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  box: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    includeFontPadding: false,
    color: colors.onSurface,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
}));
