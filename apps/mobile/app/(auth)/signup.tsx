import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PASSWORD_MIN_LENGTH } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Header } from '../../src/components/Header';
import { Icon } from '../../src/components/Icon';
import { PasswordField } from '../../src/components/PasswordField';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { colors } from '../../src/theme/colors';
import { authErrorCode, authErrorText, isAccountExists } from '../../src/utils/authErrors';
import { normalizeEmail } from '../../src/utils/email';

type Field = 'name' | 'email' | 'password' | 'confirm';

/**
 * Sign-up step 2: name, email and password. A 6-digit code is emailed (no SMS, no charge), and only
 * if the address has no account yet (one per email).
 */
export default function Signup() {
  const t = useT();
  const accountType = useSession((s) => s.pendingAccountType);
  const setPendingAuth = useSession((s) => s.setPendingAuth);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!accountType) return <Redirect href="/(auth)/account-type" />;

  const clear = (f: Field) => {
    setErrors((e) => ({ ...e, [f]: undefined }));
    setFormError(null);
    setCode(null);
  };

  const send = async () => {
    const address = normalizeEmail(email);
    const next: Partial<Record<Field, string>> = {};
    if (!name.trim()) next.name = t('auth.signup.nameRequired');
    if (!address) next.email = t('auth.email.invalid');
    if (password.length < PASSWORD_MIN_LENGTH) next.password = t('auth.signup.weak');
    else if (password !== confirm) next.confirm = t('auth.signup.mismatch');
    setErrors(next);
    if (Object.keys(next).length > 0 || !address) return;

    setBusy(true);
    setFormError(null);
    setCode(null);
    const form = { email: address, accountType, name: name.trim(), password };
    try {
      const r = await api.auth.requestSignup(form);
      setPendingAuth({ mode: 'signup', ...form });
      router.push({
        pathname: '/(auth)/otp',
        params: {
          masked: r.maskedEmail,
          expiresAt: String(Date.now() + r.expiresInSeconds * 1000),
        },
      });
    } catch (e) {
      setCode(authErrorCode(e));
      setFormError(authErrorText(e, t));
    } finally {
      setBusy(false);
    }
  };

  const exists = !!code && isAccountExists(code);

  return (
    <>
      <Header
        title={
          accountType === 'PHARMACY' ? t('auth.signup.titlePharmacy') : t('auth.signup.titleFamily')
        }
      />
      <Screen
        edges={['bottom']}
        contentStyle={{ gap: 16 }}
        footer={
          <>
            {formError ? (
              <Card tone={exists ? 'amber' : 'danger'} style={{ gap: 10, padding: 12 }}>
                <Text variant="bodyLarge" accessibilityLiveRegion="polite">
                  {formError}
                </Text>
                {exists ? (
                  <Button
                    label={t('auth.signIn.submit')}
                    variant="secondary"
                    onPress={() =>
                      router.replace({
                        pathname: '/(auth)/sign-in',
                        params: { email: normalizeEmail(email) ?? '' },
                      })
                    }
                  />
                ) : null}
              </Card>
            ) : null}
            <Button
              label={t('auth.signup.submit')}
              size="lg"
              loading={busy}
              disabled={!name || email.trim().length < 3 || !password || !confirm}
              onPress={send}
            />
          </>
        }
      >
        <TextField
          label={t('auth.signup.name')}
          value={name}
          onChangeText={(v) => {
            setName(v);
            clear('name');
          }}
          placeholder={t('auth.signup.namePlaceholder')}
          maxLength={60}
          autoComplete="name"
          autoFocus
          error={errors.name}
        />
        <TextField
          label={t('auth.email.label')}
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            clear('email');
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('auth.email.placeholder')}
          maxLength={254}
          autoComplete="email"
          textContentType="emailAddress"
          error={errors.email}
        />
        <PasswordField
          label={t('auth.signup.password')}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            clear('password');
          }}
          autoComplete="new-password"
          textContentType="newPassword"
          hint={t('auth.signup.passwordHint')}
          error={errors.password}
        />
        <PasswordField
          label={t('auth.signup.confirm')}
          value={confirm}
          onChangeText={(v) => {
            setConfirm(v);
            clear('confirm');
          }}
          autoComplete="new-password"
          textContentType="newPassword"
          error={errors.confirm}
        />

        <Text variant="bodyMedium" color="onSurfaceVariant">
          {t('auth.signup.oneEmail')}
        </Text>

        {/* What happens next: the last thing read before the pinned button. */}
        <View
          style={{
            flexDirection: 'row',
            gap: 10,
            backgroundColor: colors.mintTint,
            padding: 14,
            borderRadius: 14,
            alignItems: 'flex-start',
          }}
        >
          <Icon name="email-check-outline" size={24} color="primary" />
          <Text variant="bodyLarge" color="onSurface" style={{ flex: 1 }}>
            {t('auth.signup.codeNote')}
          </Text>
        </View>

        <Button
          label={t('auth.signIn.haveAccount')}
          variant="ghost"
          onPress={() => router.push('/(auth)/sign-in')}
        />
      </Screen>
    </>
  );
}
