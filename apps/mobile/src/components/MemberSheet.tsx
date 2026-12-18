import { router } from 'expo-router';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { replayGuide } from '../hooks/useGuide';
import { useT } from '../i18n';
import { cancelAllReminders } from '../notifications/reminders';
import { useSession } from '../store/session';
import { useSettings } from '../store/settings';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Switch56 } from './Switch56';
import { Text } from './Text';

/**
 * The menu on a family member's own phone (signed in with the admin's code). Nothing here can
 * reach anyone else's information: only this phone's text size, and disconnecting it.
 */
export function MemberSheet({
  visible,
  onClose,
  name,
}: {
  visible: boolean;
  onClose: () => void;
  name: string;
}) {
  const t = useT();
  const qc = useQueryClient();
  const largeText = useSettings((s) => s.largeText);
  const setLargeText = useSettings((s) => s.setLargeText);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setConfirm(false);
    onClose();
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await api.auth.memberLogout(useSession.getState().refreshToken);
    } catch {
      // Disconnect this phone even if the server cannot be reached.
    }
    await useSession.getState().clear();
    await cancelAllReminders().catch(() => undefined);
    qc.clear();
    setBusy(false);
    close();
    router.replace('/(auth)/account-type');
  };

  return (
    <BottomSheet visible={visible} onClose={close} title={t('member.menuTitle', { name })}>
      {confirm ? (
        <>
          <Text variant="bodyLarge">{t('member.disconnectBody')}</Text>
          <Button
            label={t('member.disconnect')}
            icon="link-variant-off"
            variant="danger"
            loading={busy}
            onPress={disconnect}
          />
          <Button label={t('common.cancel')} variant="ghost" onPress={() => setConfirm(false)} />
        </>
      ) : (
        <>
          <Text variant="bodyLarge">{t('member.menuBody', { name })}</Text>
          <Switch56 value={largeText} onValueChange={setLargeText} label={t('settings.largeText')} />
          <Button
            label={t('guide.replay')}
            icon="gesture-tap-button"
            variant="secondary"
            onPress={() => {
              close();
              replayGuide();
            }}
          />
          <Button
            label={t('member.disconnect')}
            icon="link-variant-off"
            variant="secondary"
            onPress={() => setConfirm(true)}
          />
        </>
      )}
    </BottomSheet>
  );
}
