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
import { qk } from '../../src/hooks/queries';
import { useT } from '../../src/i18n';
import { errorMessage } from '../../src/utils/errors';

/** Pharmacy tab 3: store name, address, location pin, phone and opening hours. */
export default function StoreProfile() {
  const t = useT();
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: qk.pharmacyMe,
    queryFn: () => api.pharmacies.me(),
  });
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [hours, setHours] = useState('');
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const notify = useNotify();

  useEffect(() => {
    const p = data?.profile;
    if (!p) return;
    setName(p.name);
    setAddress(p.address);
    setPhone(p.phone);
    setHours(p.openingHours);
    if (p.lat != null && p.lng != null) setPin({ lat: p.lat, lng: p.lng });
  }, [data]);


  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.pharmacies.updateProfile({
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        openingHours: hours.trim(),
        lat: pin?.lat ?? null,
        lng: pin?.lng ?? null,
      });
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
            <Button
              label={t('common.save')}
              size="lg"
              icon="content-save-outline"
              loading={busy}
              disabled={!name.trim()}
              onPress={save}
            />
          ) : undefined
        }
      >
        {isLoading ? <Loading label={t('common.loading')} /> : null}
        {isError && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {message ? <Banner icon="information-outline" tone="mint" text={message} /> : null}
        {data ? (
          <>
            <TextField label={t('pharmacy.storeName')} value={name} onChangeText={setName} />
            <TextField
              label={t('pharmacy.address')}
              value={address}
              onChangeText={setAddress}
              multiline
            />
            <TextField
              label={t('pharmacy.phone')}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
            <TextField label={t('pharmacy.hours')} value={hours} onChangeText={setHours} />
            <Text variant="titleMedium">{t('pharmacy.pin')}</Text>
            {/* Placed by hand on the map: the owner may not be standing in the shop. */}
            <Button
              label={pin ? t('pharmacy.pinChange') : t('pharmacy.pinSet')}
              icon={pin ? 'check-circle-outline' : 'map-marker-outline'}
              variant="secondary"
              onPress={() => setPicking(true)}
            />
            <MapPicker
              visible={picking}
              initial={pin}
              title={t('pharmacy.pinMapTitle')}
              onClose={() => setPicking(false)}
              onConfirm={(p) => {
                setPin(p);
                setPicking(false);
                setMessage(t('pharmacy.pinDone'));
              }}
            />
            {pin ? null : <Text variant="caption">{t('pharmacy.pinMissing')}</Text>}
          </>
        ) : null}
        <Button
          label={t('settings.title')}
          icon="cog-outline"
          variant="ghost"
          onPress={() => router.push('/settings')}
        />
      </Screen>
    </>
  );
}
