import { Redirect, useLocalSearchParams, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Header } from '../../src/components/Header';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { Halo } from '../../src/components/Misc';
import { OtpBoxes } from '../../src/components/OtpBoxes';
import { useT } from '../../src/i18n';
import { useSession, type PendingAuth } from '../../src/store/session';
import { useTour } from '../../src/store/tour';
import { authErrorCode, authErrorText, isAccountExists } from '../../src/utils/authErrors';
import { toBn, toLatinDigits, pad2 } from '../../src/utils/bangla';
import { EMAIL_OTP_LENGTH, isOtpComplete } from '../../src/utils/otp';

/** Checks the code for whatever is waiting: a sign-up, a new-device sign-in or a reset. */
function verifyPending(p: PendingAuth, otp: string) {
  switch (p.mode) {
    case 'signup':
      return api.auth.verifySignup(
        { email: p.email, accountType: p.accountType, name: p.name, password: p.password },
        otp,
      );
    case 'login':
      return api.auth.verifyLogin(p.email, otp);
    case 'reset':
      return api.auth.verifyPasswordReset(p.email, otp, p.password);
  }
}

/** Asks for a fresh code the same way the first one was asked. */
async function resendPending(p: PendingAuth): Promise<number> {
  switch (p.mode) {
    case 'signup':
      return (
        await api.auth.requestSignup({
          email: p.email,
          accountType: p.accountType,
          name: p.name,
          password: p.password,
        })
      ).expiresInSeconds;
    case 'login': {
      const r = await api.auth.login(p.email, p.password);
      return r.otpRequired ? r.expiresInSeconds : 600;
    }
    case 'reset':
      return (await api.auth.requestPasswordReset(p.email)).expiresInSeconds;
  }
}

/**
 * The 6-digit emailed code, a 10-minute countdown, resend after it. Used for sign-up, for the first
 * sign-in on a new phone and for a password reset; the form waiting for it is in pendingAuth.
 */
export default function Otp() {
  const t = useT();
  const { masked, expiresAt } = useLocalSearchParams<{
    masked?: string;
    expiresAt?: string;
  }>();
  const pending = useSession((s) => s.pendingAuth);
  const [deadline, setDeadline] = useState(Number(expiresAt) || Date.now() + 600000);
  const [left, setLeft] = useState(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setSession = useSession((s) => s.setSession);

  useEffect(() => {
    const id = setInterval(
      () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(id);
  }, [deadline]);

  if (!pending) return <Redirect href="/" />;

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await verifyPending(pending, toLatinDigits(otp));
      // Only a new account is shown around: not a sign-in on a new phone or a password reset.
      if (pending.mode === 'signup') useTour.getState().join(r.user.id);
      await setSession({
        token: r.token,
        refreshToken: r.refreshToken,
        user: r.user,
        ...(r.deviceToken ? { deviceToken: r.deviceToken } : {}),
      });
      // The first-run permissions and battery steps follow; index.tsx routes there.
      router.replace('/');
    } catch (e) {
      const code = authErrorCode(e);
      if (code === 'OTP_WRONG') {
        setError(t('auth.otp.wrong'));
        setOtp('');
      } else if (code === 'OTP_EXPIRED') {
        setError(t('auth.otp.expired'));
        setLeft(0);
      } else if (isAccountExists(code)) {
        // The address got an account while the code was on its way: sign in instead.
        setError(authErrorText(e, t));
        router.replace({ pathname: '/(auth)/sign-in', params: { email: pending.email } });
      } else {
        // Too many tries, the service being down, and so on: say which, in plain Bangla.
        setError(authErrorText(e, t));
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setError(null);
    try {
      const seconds = await resendPending(pending);
      setDeadline(Date.now() + seconds * 1000);
      setLeft(seconds);
      setOtp('');
    } catch (e) {
      setError(authErrorText(e, t));
    } finally {
      setBusy(false);
    }
  };

  const mm = Math.floor(left / 60);
  const ss = left % 60;

  return (
    <>
      <Header title={t('auth.otp.title')} />
      <Screen
        edges={['bottom']}
        contentStyle={{ gap: 20 }}
        footer={
          left === 0 ? (
            <Button
              label={t('auth.otp.resend')}
              size="lg"
              icon="email-sync-outline"
              loading={busy}
              onPress={resend}
            />
          ) : (
            <Button
              label={t('auth.otp.verify')}
              size="lg"
              loading={busy}
              disabled={!isOtpComplete(otp, EMAIL_OTP_LENGTH)}
              onPress={verify}
            />
          )
        }
      >
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Halo icon="email-lock-outline" tint="sky" size={120} />
          <Text variant="bodyLarge" color="onSurfaceVariant" style={{ marginTop: 8 }}>
            {t('auth.otp.sentTo')}
          </Text>
          <Text variant="titleLarge" color="onSurface">
            {masked ?? ''}
          </Text>
          <Text variant="bodyMedium" color="onSurfaceVariant" style={{ textAlign: 'center' }}>
            {t('auth.otp.checkSpam')}
          </Text>
        </View>
        <Text variant="titleMedium" style={{ textAlign: 'center' }}>
          {t('auth.otp.label')}
        </Text>
        <OtpBoxes
          label={t('auth.otp.label')}
          value={otp}
          onChange={(v) => {
            setOtp(v);
            setError(null);
          }}
          error={error}
          autoFocus
          length={EMAIL_OTP_LENGTH}
        />
        <Text
          variant="bodyMedium"
          color={left === 0 ? 'emergency' : 'onSurfaceVariant'}
          style={{ textAlign: 'center' }}
          accessibilityLiveRegion="polite"
        >
          {left === 0
            ? t('auth.otp.expired')
            : `${t('auth.otp.countdown')}: ${toBn(`${pad2(mm)}:${pad2(ss)}`)}`}
        </Text>
      </Screen>
    </>
  );
}
