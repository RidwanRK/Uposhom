import * as Location from 'expo-location';
import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { Button } from './Button';
import { Header } from './Header';
import { Banner } from './Misc';
import { Text } from './Text';
import type { MapPickerProps } from './MapPicker.types';

/**
 * Browser preview only (pnpm web:mock): react-native-maps has no web build, so instead of a map
 * this offers the browser's own location, which is enough to try the screens that need a point.
 */
export function MapPicker({ visible, title, onConfirm, onClose }: MapPickerProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const useCurrent = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setMessage(t('explore.locationDenied'));
      const pos = await Location.getCurrentPositionAsync({});
      onConfirm({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch {
      setMessage(t('explore.locationDenied'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Header title={title ?? t('map.title')} onBack={onClose} />
        <View style={styles.body}>
          {message ? <Banner text={message} /> : null}
          <Text variant="bodyLarge">{t('map.unavailable')}</Text>
          <Button
            label={t('map.useCurrent')}
            icon="crosshairs-gps"
            loading={busy}
            onPress={() => void useCurrent()}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { gap: 16, padding: 16 },
});
