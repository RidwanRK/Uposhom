import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { PASSWORD_MIN_LENGTH } from '@uposhom/shared';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Header } from '../../src/components/Header';
import { PasswordField } from '../../src/components/PasswordField';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { authErrorCode, authErrorText } from '../../src/utils/authErrors';
import { normalizeBdMsisdn } from '../../src/utils/phone';

type Field = 'phone' | 'password' | 'confirm';

/**
 * Forgot password: phone and the new password, then the SMS code. Also where an account from
 * before passwords creates its first one (notSet=1). After the code, every other phone is signed
 * out.
 */
export default function Forgot() {
  const t = useT();
  const params = useLocalSearchParams<{ msisdn?: string; notSet?: string }>();
  const setPendingAuth = useSession((s) => s.setPendingAuth);
  const notSet = params.notSet === '1';
  const [phone, setPhone] = useState(params.msisdn ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [noAccount, setNoAccount] = useState(false);
  const [busy, setBusy] = useState(false);

  const clear = (f: Field) => {
    setErrors((e) => ({ ...e, [f]: undefined }));
    setFormError(null);
    setNoAccount(false);
  };

  const send = async () => {
    const msisdn = normalizeBdMsisdn(phone);
    const next: Partial<Record<Field, string>> = {};
    if (!msisdn) next.phone = t('auth.phone.invalid');
    if (password.length < PASSWORD_MIN_LENGTH) next.password = t('auth.signup.weak');
    else if (password !== confirm) next.confirm = t('auth.signup.mismatch');
    setErrors(next);
    if (Object.keys(next).length > 0 || !msisdn) return;

    setBusy(true);
    setFormError(null);
    try {
      const r = await api.auth.requestPasswordReset(msisdn);
      setPendingAuth({ mode: 'reset', msisdn, password });
      router.push({
        pathname: '/(auth)/otp',
        params: {
          masked: r.maskedPhone,
          expiresAt: String(Date.now() + r.expiresInSeconds * 1000),
        },
      });
    } catch (e) {
      setNoAccount(authErrorCode(e) === 'NO_ACCOUNT');
      setFormError(authErrorText(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header title={notSet ? t('auth.forgot.setTitle') : t('auth.forgot.title')} tone="plain" />
      <Screen edges={['bottom']} contentStyle={{ gap: 16 }}>
        <Card tone={notSet ? 'amber' : 'mint'}>
          <Text variant="bodyLarge">
            {notSet ? t('auth.forgot.notSet') : t('auth.forgot.hint')}
          </Text>
        </Card>
        <TextField
          label={t('auth.phone.label')}
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            clear('phone');
          }}
          keyboardType="phone-pad"
          placeholder={t('auth.phone.placeholder')}
          maxLength={18}
          autoComplete="tel"
          error={errors.phone}
          style={{ fontSize: 22, letterSpacing: 1 }}
        />
        <PasswordField
          label={t('auth.forgot.password')}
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

        {formError ? (
          <Card tone={noAccount ? 'amber' : 'danger'} style={{ gap: 10 }}>
            <Text variant="bodyLarge" accessibilityLiveRegion="polite">
              {formError}
            </Text>
            {noAccount ? (
              <Button
                label={t('auth.signIn.create')}
                variant="secondary"
                onPress={() => router.replace('/(auth)/account-type')}
              />
            ) : null}
          </Card>
        ) : null}

        <Button
          label={t('auth.forgot.submit')}
          loading={busy}
          disabled={phone.length < 4 || !password || !confirm}
          onPress={send}
        />
      </Screen>
    </>
  );
}
