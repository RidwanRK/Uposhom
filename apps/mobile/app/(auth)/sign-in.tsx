import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { LogoMark } from '../../src/components/Decor';
import { HeroLayout } from '../../src/components/HeroLayout';
import { Icon } from '../../src/components/Icon';
import { Avatar } from '../../src/components/Misc';
import { PasswordField } from '../../src/components/PasswordField';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { colors } from '../../src/theme/colors';
import { authErrorCode, authErrorText } from '../../src/utils/authErrors';
import { toBn } from '../../src/utils/bangla';
import { maskMsisdn, normalizeBdMsisdn } from '../../src/utils/phone';

/**
 * Sign-in: phone and password. The account last used on this phone is offered first, so signing
 * back in is just the password. A code is sent only when this phone has not been proven for the
 * account before (no device token), never on every sign-in.
 */
export default function SignIn() {
  const t = useT();
  const params = useLocalSearchParams<{ msisdn?: string }>();
  const saved = useSession((s) => s.savedAccount);
  const deviceTokens = useSession((s) => s.deviceTokens);
  const setSession = useSession((s) => s.setSession);
  const setPendingAuth = useSession((s) => s.setPendingAuth);
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);

  const [useSaved, setUseSaved] = useState(
    !!saved && (!params.msisdn || params.msisdn === saved.msisdn),
  );
  const [phone, setPhone] = useState(params.msisdn ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const msisdn = useSaved && saved ? saved.msisdn : normalizeBdMsisdn(phone);
  const knownDevice = !!msisdn && !!deviceTokens[msisdn];

  const submit = async () => {
    if (!msisdn) {
      setError(t('auth.phone.invalid'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.auth.login(msisdn, password, deviceTokens[msisdn]);
      if (r.otpRequired) {
        setPendingAuth({ mode: 'login', msisdn, password });
        router.push({
          pathname: '/(auth)/otp',
          params: {
            masked: r.maskedPhone,
            expiresAt: String(Date.now() + r.expiresInSeconds * 1000),
          },
        });
        return;
      }
      await setSession({ token: r.token, refreshToken: r.refreshToken, user: r.user });
      router.replace('/');
    } catch (e) {
      if (authErrorCode(e) === 'PASSWORD_NOT_SET') {
        router.push({ pathname: '/(auth)/forgot', params: { msisdn, notSet: '1' } });
        return;
      }
      setError(authErrorText(e, t));
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <HeroLayout
      hero={
        <>
          <View style={{ alignSelf: 'stretch' }}>
            <Segmented
              tone="onDark"
              options={[
                { value: 'bn', label: 'বাংলা' },
                { value: 'en', label: 'English' },
              ]}
              value={language}
              onChange={setLanguage}
            />
          </View>
          <LogoMark size={76} />
          <View style={{ alignItems: 'center', gap: 2, paddingBottom: 6 }}>
            <Text
              variant="headlineMedium"
              style={{ color: colors.onPrimary, textAlign: 'center' }}
              accessibilityRole="header"
            >
              {useSaved ? t('auth.signIn.welcomeBack') : t('auth.signIn.title')}
            </Text>
            <Text variant="bodyLarge" style={{ color: colors.sand, textAlign: 'center' }}>
              {t('common.tagline')}
            </Text>
          </View>
        </>
      }
    >
      {useSaved && saved ? (
        <Card style={styles.saved}>
          <Avatar emoji="🙂" size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            {saved.name ? <Text variant="titleLarge">{saved.name}</Text> : null}
            <Text variant="bodyLarge" color="onSurfaceVariant">
              {toBn(maskMsisdn(saved.msisdn))}
            </Text>
          </View>
          <Icon name="check-decagram" size={26} color="primary" />
        </Card>
      ) : (
        <TextField
          label={t('auth.signIn.phone')}
          icon="phone-outline"
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            setError(null);
          }}
          keyboardType="phone-pad"
          placeholder={t('auth.phone.placeholder')}
          maxLength={18}
          autoComplete="tel"
          style={{ fontSize: 22, letterSpacing: 1 }}
        />
      )}

      <PasswordField
        label={t('auth.signIn.password')}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setError(null);
        }}
        error={error}
        autoFocus={useSaved}
        onSubmitEditing={() => void submit()}
      />

      {!knownDevice ? (
        <View style={styles.note}>
          <Icon name="cellphone-message" size={20} color="onSurfaceVariant" />
          <Text variant="bodyMedium" style={{ flex: 1 }}>
            {t('auth.signIn.newDevice')}
          </Text>
        </View>
      ) : null}

      <Button
        label={t('auth.signIn.submit')}
        loading={busy}
        disabled={password.length === 0 || (!useSaved && phone.length < 4)}
        onPress={submit}
      />
      <Button
        label={t('auth.signIn.forgot')}
        variant="ghost"
        onPress={() =>
          router.push({ pathname: '/(auth)/forgot', params: msisdn ? { msisdn } : {} })
        }
      />
      {useSaved ? (
        <Button
          label={t('auth.signIn.another')}
          variant="secondary"
          onPress={() => {
            setUseSaved(false);
            setPassword('');
            setError(null);
          }}
        />
      ) : null}
      <Button
        label={t('auth.signIn.create')}
        variant="tonal"
        onPress={() => router.push('/(auth)/account-type')}
      />
    </HeroLayout>
  );
}

const styles = StyleSheet.create({
  saved: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
