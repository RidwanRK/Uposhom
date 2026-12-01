import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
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
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../../src/config/support';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { colors } from '../../src/theme/colors';
import { authErrorCode, authErrorText, isAccountExists } from '../../src/utils/authErrors';
import { toBn } from '../../src/utils/bangla';
import { normalizeBdMsisdn } from '../../src/utils/phone';
import { useTheme } from '../../src/theme/useTheme';

type Field = 'name' | 'phone' | 'password' | 'confirm';

/**
 * Sign-up step 2: name, phone and password, with the OTP opt-in disclosed directly above the
 * button. The code is sent only if the number has no account yet (one per number).
 */
export default function Signup() {
  useTheme();
  const t = useT();
  const accountType = useSession((s) => s.pendingAccountType);
  const setPendingAuth = useSession((s) => s.setPendingAuth);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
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
    const msisdn = normalizeBdMsisdn(phone);
    const next: Partial<Record<Field, string>> = {};
    if (!name.trim()) next.name = t('auth.signup.nameRequired');
    if (!msisdn) next.phone = t('auth.phone.invalid');
    if (password.length < PASSWORD_MIN_LENGTH) next.password = t('auth.signup.weak');
    else if (password !== confirm) next.confirm = t('auth.signup.mismatch');
    setErrors(next);
    if (Object.keys(next).length > 0 || !msisdn) return;

    setBusy(true);
    setFormError(null);
    setCode(null);
    const form = { msisdn, accountType, name: name.trim(), password };
    try {
      const r = await api.auth.requestSignup(form);
      setPendingAuth({ mode: 'signup', ...form });
      router.push({
        pathname: '/(auth)/otp',
        params: {
          masked: r.maskedPhone,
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

  const blocked = code === 'NUMBER_BLOCKED'; // no retry button for a blocked number
  const exists = !!code && isAccountExists(code);

  return (
    <>
      <Header
        title={
          accountType === 'PHARMACY' ? t('auth.signup.titlePharmacy') : t('auth.signup.titleFamily')
        }
      />
      <Screen edges={['bottom']} contentStyle={{ gap: 16 }}>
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
          {t('auth.signup.oneNumber')}
        </Text>

        {formError ? (
          <Card tone={exists ? 'amber' : 'danger'} style={{ gap: 10 }}>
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
                    params: { msisdn: normalizeBdMsisdn(phone) ?? '' },
                  })
                }
              />
            ) : null}
          </Card>
        ) : null}

        {code === 'NOT_ON_TEST_LIST' ? (
          <Card tone="amber">
            <Text variant="titleMedium">{t('auth.phone.support')}</Text>
            <Text
              variant="bodyLarge"
              onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
              style={{ color: colors.primary }}
            >
              {SUPPORT_EMAIL}
            </Text>
            <Text
              variant="bodyLarge"
              onPress={() => void Linking.openURL(`tel:${SUPPORT_PHONE}`)}
              style={{ color: colors.primary }}
            >
              {toBn(SUPPORT_PHONE)}
            </Text>
          </Card>
        ) : null}

        {/* The opt-in disclosure sits directly above the button. */}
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
          <Icon name="shield-check-outline" size={24} color="accent" />
          <Text variant="bodyLarge" color="onSurface" style={{ flex: 1 }}>
            {t('auth.phone.disclosure')} {t('auth.phone.noCharge')}
          </Text>
        </View>

        {!blocked ? (
          <Button
            label={t('auth.signup.submit')}
            loading={busy}
            disabled={!name || phone.length < 4 || !password || !confirm}
            onPress={send}
          />
        ) : null}
        <Button
          label={t('auth.signIn.haveAccount')}
          variant="ghost"
          onPress={() => router.push('/(auth)/sign-in')}
        />
      </Screen>
    </>
  );
}
