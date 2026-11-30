import { useState } from 'react';
import { Pressable, View, type TextInputProps } from 'react-native';
import { useT } from '../i18n';
import { MIN_TOUCH } from '../theme/spacing';
import { Icon } from './Icon';
import { Text } from './Text';
import { TextField } from './TextField';

interface Props extends Omit<TextInputProps, 'secureTextEntry'> {
  label: string;
  error?: string | null;
  hint?: string;
}

/** A password box with a large "show / hide" button under it (easier than a small eye icon). */
export function PasswordField({ label, error, hint, ...rest }: Props) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  return (
    <View style={{ gap: 2 }}>
      <TextField
        label={label}
        error={error}
        hint={hint}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="password"
        textContentType="password"
        maxLength={128}
        {...rest}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? t('auth.hidePassword') : t('auth.showPassword')}
        onPress={() => setVisible((v) => !v)}
        style={{
          minHeight: MIN_TOUCH,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          alignSelf: 'flex-start',
        }}
      >
        <Icon name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color="primary" />
        <Text variant="bodyLarge" color="primary">
          {visible ? t('auth.hidePassword') : t('auth.showPassword')}
        </Text>
      </Pressable>
    </View>
  );
}
