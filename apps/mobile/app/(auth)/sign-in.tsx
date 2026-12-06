import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { LogoBadge } from '../../src/components/Decor';
import { HeroLayout } from '../../src/components/HeroLayout';
import { Icon } from '../../src/components/Icon';
import { Avatar } from '../../src/components/Misc';
import { PasswordField } from '../../src/components/PasswordField';
import { Segmented } from '../../src/components/Segmented';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { Divider } from '../../src/components/ui/divider';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { colors } from '../../src/theme/colors';
import { authErrorCode, authErrorText } from '../../src/utils/authErrors';
import { maskEmail, normalizeEmail } from '../../src/utils/email';

/**
 * Sign-in: email and password. The account last used on this phone is offered first, so signing
 * back in is just the password. A code is emailed only when this phone has not been proven for the
 * account before (no device token), never on every sign-in.
 */
export default function SignIn() {
  const t = useT();
  const params = useLocalSearchParams<{ email?: string }>();
  const saved = useSession((s) => s.savedAccount);
  const deviceTokens = useSession((s) => s.deviceTokens);
  const setSession = useSession((s) => s.setSession);
  const setPendingAuth = useSession((s) => s.setPendingAuth);
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);

  const [useSaved, setUseSaved] = useState(
    !!saved && (!params.email || params.email === saved.email),
  );
  const [typed, setTyped] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const email = useSaved && saved ? saved.email : normalizeEmail(typed);
  const knownDevice = !!email && !!deviceTokens[email];

  const submit = async () => {
    if (!email) {
      setError(t('auth.email.invalid'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.auth.login(email, password, deviceTokens[email]);
      if (r.otpRequired) {
        setPendingAuth({ mode: 'login', email, password });
        router.push({
          pathname: '/(auth)/otp',
          params: {
            masked: r.maskedEmail,
            expiresAt: String(Date.now() + r.expiresInSeconds * 1000),
          },
        });
        return;
      }
      await setSession({ token: r.token, refreshToken: r.refreshToken, user: r.user });
      router.replace('/');
    } catch (e) {
      if (authErrorCode(e) === 'PASSWORD_NOT_SET') {
        router.push({ pathname: '/(auth)/forgot', params: { email, notSet: '1' } });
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
      footer={
        <Button
          label={t('auth.signIn.submit')}
          size="lg"
          loading={busy}
          disabled={password.length === 0 || (!useSaved && typed.trim().length < 3)}
          onPress={submit}
        />
      }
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
          <LogoBadge size={76} />
          <View style={{ alignItems: 'center', gap: 2, paddingBottom: 6 }}>
            <Text
              variant="displayLarge"
              style={{ color: colors.onPrimary, textAlign: 'center' }}
              accessibilityRole="header"
            >
              {useSaved ? t('auth.signIn.welcomeBack') : t('auth.signIn.title')}
            </Text>
            <Text
              variant="bodyLarge"
              style={{ color: colors.onPrimaryContainer, textAlign: 'center' }}
            >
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
              {maskEmail(saved.email)}
            </Text>
          </View>
          <Icon name="check-decagram" size={26} color="primary" />
        </Card>
      ) : (
        <TextField
          label={t('auth.signIn.email')}
          icon="email-outline"
          value={typed}
          onChangeText={(v) => {
            setTyped(v);
            setError(null);
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('auth.email.placeholder')}
          maxLength={254}
          autoComplete="email"
          textContentType="emailAddress"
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

      {/* Forgot sits right under the password, where someone who is stuck is already looking. */}
      <Button
        label={t('auth.signIn.forgot')}
        variant="ghost"
        icon="lock-reset"
        fullWidth={false}
        style={{ marginTop: -10, paddingHorizontal: 8 }}
        onPress={() => router.push({ pathname: '/(auth)/forgot', params: email ? { email } : {} })}
      />

      {!knownDevice ? (
        <View style={styles.note}>
          <Icon name="email-fast-outline" size={20} color="onSurfaceVariant" />
          <Text variant="bodyMedium" style={{ flex: 1 }}>
            {t('auth.signIn.newDevice')}
          </Text>
        </View>
      ) : null}

      {/* Other ways in, kept apart from signing in so they are not pressed by mistake. */}
      <View style={styles.others}>
        <Divider style={{ marginBottom: 6 }} />
        {useSaved ? (
          <Button
            label={t('auth.signIn.another')}
            variant="secondary"
            icon="account-switch-outline"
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
          icon="account-plus-outline"
          onPress={() => router.push('/(auth)/account-type')}
        />
        <Button
          label={t('member.startTitle')}
          variant="ghost"
          icon="cellphone-key"
          onPress={() => router.push('/(auth)/member-code')}
        />
      </View>
    </HeroLayout>
  );
}

const styles = StyleSheet.create({
  saved: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  others: { gap: 10, marginTop: 4 },
});
