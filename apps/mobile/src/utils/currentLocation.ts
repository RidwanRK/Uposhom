import * as Location from 'expo-location';
import type { LatLng } from '../components/MapPicker.types';
import { addressLine } from './address';

/** A fix wider than this is the phone's approximate location: not good enough to deliver to. */
const ROUGH_METERS = 200;
const WAIT_MS = 15_000;

/**
 * Where the phone is now, asking for permission if needed. Null when it is refused or location is
 * off. `rough` means only an approximate spot, which the person should check on the map. A fresh
 * reading is tried first: the last known one can be from another part of town.
 */
export async function currentLocation(): Promise<{ point: LatLng; rough: boolean } | null> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return null;
    const fresh = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(
      () => null,
    );
    const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS));
    const now = await Promise.race([fresh, late]);
    const pos = now ?? (await Location.getLastKnownPositionAsync());
    if (!pos) return null;
    return {
      point: { lat: pos.coords.latitude, lng: pos.coords.longitude },
      rough: !now || (pos.coords.accuracy ?? Infinity) > ROUGH_METERS,
    };
  } catch {
    return null;
  }
}

/** The address of a spot from the phone's own geocoder (no extra API). Empty when it has none. */
export async function addressOf(point: LatLng): Promise<string> {
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: point.lat, longitude: point.lng });
    return addressLine(a);
  } catch {
    return '';
  }
}
