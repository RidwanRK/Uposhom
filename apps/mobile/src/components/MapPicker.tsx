import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import MapView, { PROVIDER_GOOGLE } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { Button } from './Button';
import { Header } from './Header';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Banner } from './Misc';
import { PlaceSearch } from './PlaceSearch';
import { Text } from './Text';
import { DHAKA, type LatLng, type MapPickerProps } from './MapPicker.types';

/** About a kilometre across: street names are readable. */
const DELTA = 0.01;
const PIN = 48;

/**
 * Full-screen Google map with a pin fixed in the centre: the user moves the map under the pin
 * (easier on a small phone than dragging a marker) and confirms. Only coarse location is used, for
 * the "my location" shortcut; the exact point always comes from the user placing the pin. The
 * search box on top jumps the map to a named place, after which the user fine-tunes the pin.
 */
export function MapPicker({ visible, initial, title, onConfirm, onClose }: MapPickerProps) {
  const t = useT();
  const map = useRef<MapView>(null);
  const [center, setCenter] = useState<LatLng>(initial ?? DHAKA);
  const [hasPermission, setHasPermission] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const moveTo = (p: LatLng) =>
    map.current?.animateToRegion(
      { latitude: p.lat, longitude: p.lng, latitudeDelta: DELTA, longitudeDelta: DELTA },
      400,
    );

  const currentPosition = async (): Promise<LatLng> => {
    const pos =
      (await Location.getLastKnownPositionAsync()) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  };

  const goToMe = async () => {
    setLocating(true);
    setMessage(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setMessage(t('explore.locationDenied'));
      setHasPermission(true);
      moveTo(await currentPosition());
    } catch {
      setMessage(t('explore.locationDenied'));
    } finally {
      setLocating(false);
    }
  };

  // Each time the picker opens: start from the given point, or from the phone's location when it
  // was allowed before (never asking here; the button asks).
  useEffect(() => {
    if (!visible) return;
    setCenter(initial ?? DHAKA);
    setMessage(null);
    void Location.getForegroundPermissionsAsync()
      .then(async (p) => {
        setHasPermission(p.granted);
        if (p.granted && !initial) moveTo(await currentPosition());
      })
      .catch(() => undefined);
  }, [visible]);

  const start = initial ?? DHAKA;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Header title={title ?? t('map.title')} onBack={onClose} />
        <View style={styles.mapWrap}>
          <MapView
            ref={map}
            provider={PROVIDER_GOOGLE}
            style={StyleSheet.absoluteFill}
            initialRegion={{
              latitude: start.lat,
              longitude: start.lng,
              latitudeDelta: DELTA,
              longitudeDelta: DELTA,
            }}
            showsUserLocation={hasPermission}
            showsMyLocationButton={false}
            toolbarEnabled={false}
            onRegionChangeComplete={(r) => setCenter({ lat: r.latitude, lng: r.longitude })}
          />
          {/* The pin's tip sits exactly on the map's centre, which is the chosen point. */}
          <View pointerEvents="none" style={styles.pin}>
            <Icon name="map-marker" size={PIN} color="primary" />
          </View>
          <View pointerEvents="none" style={styles.dot} />
          <PlaceSearch near={center} onPick={moveTo} />
          <View style={styles.meButton}>
            <IconButton
              icon={locating ? 'crosshairs' : 'crosshairs-gps'}
              label={t('map.myLocation')}
              onPress={() => void goToMe()}
            />
          </View>
        </View>
        <SafeAreaView edges={['bottom']} style={styles.panel}>
          {message ? <Banner text={message} /> : null}
          <Text variant="bodyMedium" color="onSurfaceVariant">
            {t('map.hint')}
          </Text>
          <Button
            label={t('map.confirm')}
            icon="check"
            size="lg"
            onPress={() => onConfirm(center)}
          />
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  mapWrap: { flex: 1 },
  pin: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -PIN / 2,
    marginTop: -PIN,
  },
  dot: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 6,
    height: 6,
    marginLeft: -3,
    marginTop: -3,
    borderRadius: 3,
    backgroundColor: colors.onSurface,
    opacity: 0.35,
  },
  meButton: { position: 'absolute', right: 12, bottom: 12 },
  panel: { gap: 12, padding: 16, backgroundColor: colors.background },
});
