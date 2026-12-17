import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../src/api/client';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Header } from '../../src/components/Header';
import { Halo } from '../../src/components/Misc';
import { OtpBoxes } from '../../src/components/OtpBoxes';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { useTour } from '../../src/store/tour';
import { authErrorText } from '../../src/utils/authErrors';
import { toLatinDigits } from '../../src/utils/bangla';
import { isOtpComplete } from '../../src/utils/otp';

const CODE_LENGTH = 6;

/**
 * A family member's own phone: they type the 6-digit code the admin made on their page. No email,
 * password or number. The phone then shows only their medicines (and anyone the admin allowed).
 */
export default function MemberCode() {
  const t = useT();
  const setSession = useSession((s) => s.setSession);
  const setLargeText = useSettings((s) => s.setLargeText);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.auth.memberPair(toLatinDigits(code));
      useTour.getState().join(r.user.id);
      await setSession({ token: r.token, refreshToken: r.refreshToken, user: r.user });
      // Most members whose medicines someone else manages read more easily with large text.
      setLargeText(true);
      // The first-run permissions and battery steps follow; index.tsx routes there.
      router.replace('/');
    } catch (e) {
      setCode('');
      setError(
        e instanceof ApiError && e.code === 'INVALID_CODE'
          ? t('member.codeWrong')
          : e instanceof ApiError && e.code === 'RATE_LIMITED'
            ? t('member.codeTooMany')
            : authErrorText(e, t),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header title={t('member.codeTitle')} />
      <Screen
        edges={['bottom']}
        contentStyle={{ gap: 20 }}
        footer={
          <Button
            label={t('member.connect')}
            size="lg"
            icon="cellphone-link"
            loading={busy}
            disabled={!isOtpComplete(code, CODE_LENGTH)}
            onPress={connect}
          />
        }
      >
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Halo icon="cellphone-key" tint="sky" size={120} />
          <Text variant="bodyLarge" style={{ textAlign: 'center', marginTop: 8 }}>
            {t('member.codeBody')}
          </Text>
        </View>
        <OtpBoxes
          label={t('member.codeLabel')}
          value={code}
          onChange={(v) => {
            setCode(v);
            setError(null);
          }}
          error={error}
          autoFocus
          length={CODE_LENGTH}
        />
      </Screen>
    </>
  );
}
