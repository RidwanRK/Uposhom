import { Platform } from 'react-native';

/** The local Android module in modules/dose-alarm. */
export interface DoseAlarmModule {
  createAlarmChannel: (id: string, name: string) => void;
  setShowOverLockScreen: (show: boolean) => void;
  canUseFullScreenIntent: () => boolean;
  openFullScreenIntentSettings: () => void;
}

let mod: DoseAlarmModule | null | undefined;

/** Loaded lazily, like Notifee: null on the web preview and in builds without the native code. */
export function getDoseAlarm(): DoseAlarmModule | null {
  if (mod !== undefined) return mod;
  if (Platform.OS !== 'android') {
    mod = null;
    return mod;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo') as typeof import('expo');
    mod = expo.requireOptionalNativeModule<DoseAlarmModule>('DoseAlarm');
  } catch {
    mod = null;
  }
  return mod;
}

/** Only the alarm screen may sit over the lock screen: the rest of the app holds health records. */
export function setShowOverLockScreen(show: boolean): void {
  getDoseAlarm()?.setShowOverLockScreen(show);
}
