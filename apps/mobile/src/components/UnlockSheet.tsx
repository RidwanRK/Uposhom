import { useState } from 'react';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { useT } from '../i18n';
import { useSettings } from '../store/settings';
import { authErrorText } from '../utils/authErrors';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { PasswordField } from './PasswordField';
import { Text } from './Text';

/**
 * Unlocks a phone that an admin locked to one family member. The account password is checked by
 * the server (no SMS), and wrong tries count towards the same lock as sign-in.
 */
export function UnlockSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const unlockDevice = useSettings((s) => s.unlockDevice);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setPassword('');
    setError(null);
    onClose();
  };

  const unlock = async () => {
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      await api.auth.confirmPassword(password);
      unlockDevice();
      close();
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'WRONG_CREDENTIALS'
          ? t('deviceLock.wrongPassword')
          : authErrorText(e, t),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={close} title={t('deviceLock.unlock')}>
      <Text variant="bodyLarge">{t('deviceLock.unlockBody')}</Text>
      <PasswordField
        label={t('deviceLock.password')}
        value={password}
        onChangeText={setPassword}
        error={error}
        onSubmitEditing={() => void unlock()}
      />
      <Button
        label={t('deviceLock.unlock')}
        icon="lock-open-variant-outline"
        loading={busy}
        disabled={!password}
        onPress={unlock}
      />
    </BottomSheet>
  );
}
