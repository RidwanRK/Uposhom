import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { api } from '../../src/api/endpoints';
import { Button } from '../../src/components/Button';
import { Header } from '../../src/components/Header';
import { MapPicker } from '../../src/components/MapPicker';
import { Banner, ErrorState, Loading } from '../../src/components/Misc';
import { Screen } from '../../src/components/Screen';
import { Text } from '../../src/components/Text';
import { TextField } from '../../src/components/TextField';
import { useNotify } from '../../src/components/Toast';
import { TourTarget } from '../../src/components/TourTarget';
import { qk } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { errorMessage } from '../../src/utils/errors';
import { isStorePhone } from '../../src/utils/orders';
import {
  EMPTY_PROFILE_DRAFT,
  syncProfileDraft,
  toProfilePayload,
  type ProfileDraft,
} from '../../src/utils/pharmacyProfile';

/** Pharmacy tab 3: store name, address, location pin, phone and opening hours. */
export default function StoreProfile() {
  const t = useT();
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.pharmacyMe,
    queryFn: () => api.pharmacies.me(),
  });
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_PROFILE_DRAFT);
  const [dirty, setDirty] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const notify = useNotify();

  useEffect(() => {
    setDraft((prev) => syncProfileDraft(prev, dirty, data?.profile));
  }, [data, dirty]);

  // Customers call this number: a typo like "12" must not be saved.
  const phoneBad = !isStorePhone(draft.phone);

  const patch = (next: Partial<ProfileDraft>) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, ...next }));
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.pharmacies.updateProfile(toProfilePayload(draft));
      setDirty(false);
      await qc.invalidateQueries({ queryKey: qk.pharmacyMe });
      notify(t('pharmacy.saved'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header title={t('pharmacy.profileTitle')} noBack />
      <Screen
        edges={[]}
        footer={
          data ? (
            <TourTarget id="shop.save">
              <Button
                label={t('common.save')}
                size="lg"
                icon="content-save-outline"
                loading={busy}
                disabled={!draft.name.trim() || phoneBad}
                onPress={save}
              />
            </TourTarget>
          ) : undefined
        }
      >
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {message ? <Banner icon="information-outline" text={message} /> : null}
        {data ? (
          <>
            <TourTarget id="shop.details" style={{ gap: 20 }}>
              <TextField
                label={t('pharmacy.storeName')}
                value={draft.name}
                onChangeText={(name) => patch({ name })}
              />
              <TextField
                label={t('pharmacy.address')}
                value={draft.address}
                onChangeText={(address) => patch({ address })}
                multiline
              />
              <TextField
                label={t('pharmacy.phone')}
                value={draft.phone}
                onChangeText={(phone) => patch({ phone })}
                keyboardType="phone-pad"
                error={phoneBad ? t('pharmacy.phoneInvalid') : null}
              />
              <TextField
                label={t('pharmacy.hours')}
                value={draft.hours}
                onChangeText={(hours) => patch({ hours })}
              />
            </TourTarget>
            <Text variant="titleMedium">{t('pharmacy.pin')}</Text>
            {/* Placed by hand on the map: the owner may not be standing in the shop. */}
            <TourTarget id="shop.pin">
              <Button
                label={draft.pin ? t('pharmacy.pinChange') : t('pharmacy.pinSet')}
                icon={draft.pin ? 'check-circle-outline' : 'map-marker-outline'}
                variant="secondary"
                onPress={() => setPicking(true)}
              />
            </TourTarget>
            <MapPicker
              visible={picking}
              initial={draft.pin}
              title={t('pharmacy.pinMapTitle')}
              onClose={() => setPicking(false)}
              onConfirm={(pin) => {
                patch({ pin });
                setPicking(false);
                setMessage(t('pharmacy.pinDone'));
              }}
            />
            {draft.pin ? null : <Text variant="caption">{t('pharmacy.pinMissing')}</Text>}
          </>
        ) : null}
        <TourTarget id="shop.settings">
          <Button
            label={t('settings.title')}
            icon="cog-outline"
            variant="ghost"
            onPress={() => router.push('/settings')}
          />
        </TourTarget>
      </Screen>
    </>
  );
}
