import { Platform } from 'react-native';

/** Whether the phone can read a language aloud (modules/read-aloud). */
export type VoiceStatus = 'ok' | 'missingData' | 'unsupported';

interface Subscription {
  remove: () => void;
}

/** The local Android module in modules/read-aloud. */
export interface ReadAloudModule {
  /** Outcome arrives as onDone / onError / onStopped with the same `id`. */
  speak: (id: string, text: string, lang: string, rate: number) => Promise<void>;
  stop: () => Promise<void>;
  status: (lang: string) => Promise<VoiceStatus>;
  /** Opens the phone's screen for downloading voices. False when there is none. */
  installVoiceData: () => boolean;
  addListener(event: 'onDone' | 'onStopped', cb: (e: { id: string }) => void): Subscription;
  addListener(
    event: 'onError',
    cb: (e: { id: string; reason?: VoiceStatus | 'failed' }) => void,
  ): Subscription;
}

let mod: ReadAloudModule | null | undefined;

/** Loaded lazily, like the alarm module: null on the web preview and in builds without the native code. */
export function getReadAloud(): ReadAloudModule | null {
  if (mod !== undefined) return mod;
  if (Platform.OS !== 'android') {
    mod = null;
    return mod;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo') as typeof import('expo');
    mod = expo.requireOptionalNativeModule<ReadAloudModule>('ReadAloud');
  } catch {
    mod = null;
  }
  return mod;
}
