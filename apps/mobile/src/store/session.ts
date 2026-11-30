import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { SessionUser } from '@uposhom/shared';

/**
 * Tokens live in expo-secure-store (Android Keystore backed), never in plain storage.
 * The JWT only carries our own ids: no phone number and no Applink subscriberId.
 */
const KEYS = {
  access: 'uposhom.access',
  refresh: 'uposhom.refresh',
  user: 'uposhom.user',
  // These two outlive sign-out on purpose: they are how "sign back in" skips the SMS code.
  devices: 'uposhom.deviceTokens',
  saved: 'uposhom.savedAccount',
} as const;

/** The last account signed in on this phone, offered first on the sign-in screen. */
export interface SavedAccount {
  /** Local form, 01XXXXXXXXX. */
  msisdn: string;
  name: string | null;
  role: SessionUser['role'];
}

/**
 * A sign-up, new-device sign-in or reset waiting for its SMS code. Memory only (never stored): it
 * holds the typed password, which the server needs again with the code.
 */
export type PendingAuth =
  | {
      mode: 'signup';
      msisdn: string;
      password: string;
      name: string;
      accountType: 'INDIVIDUAL' | 'PHARMACY';
    }
  | { mode: 'login'; msisdn: string; password: string }
  | { mode: 'reset'; msisdn: string; password: string };

const localMsisdn = (m: string) => (m.startsWith('880') ? m.slice(2) : m);

// expo-secure-store has no web implementation; the web build is only a developer preview.
const memory = new Map<string, string>();
const store = {
  get: async (k: string) =>
    Platform.OS === 'web' ? (memory.get(k) ?? null) : SecureStore.getItemAsync(k),
  set: async (k: string, v: string) => {
    if (Platform.OS === 'web') memory.set(k, v);
    else await SecureStore.setItemAsync(k, v);
  },
  del: async (k: string) => {
    if (Platform.OS === 'web') memory.delete(k);
    else await SecureStore.deleteItemAsync(k);
  },
};

interface SessionState {
  hydrated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  /** Account type picked on sign-up step 1, sent with the first OTP verify. */
  pendingAccountType: 'INDIVIDUAL' | 'PHARMACY' | null;
  /** Permissions + battery onboarding finished once after sign-in. */
  onboarded: boolean;
  /** Per number (local form): the server's proof that this phone passed a code for that account. */
  deviceTokens: Record<string, string>;
  savedAccount: SavedAccount | null;
  pendingAuth: PendingAuth | null;
  hydrate: () => Promise<void>;
  setSession: (s: {
    token: string;
    refreshToken?: string;
    user: SessionUser;
    deviceToken?: string;
  }) => Promise<void>;
  setPendingAuth: (p: PendingAuth | null) => void;
  /** After the account is deleted: this phone stops offering it and drops its device token. */
  forgetAccount: () => Promise<void>;
  setTokens: (token: string, refreshToken?: string) => Promise<void>;
  setPendingAccountType: (t: 'INDIVIDUAL' | 'PHARMACY') => void;
  setOnboarded: (v: boolean) => Promise<void>;
  clear: () => Promise<void>;
}

export const useSession = create<SessionState>((set, get) => ({
  hydrated: false,
  accessToken: null,
  refreshToken: null,
  user: null,
  pendingAccountType: null,
  onboarded: false,
  deviceTokens: {},
  savedAccount: null,
  pendingAuth: null,

  hydrate: async () => {
    try {
      const [access, refresh, user, onboarded, devices, saved] = await Promise.all([
        store.get(KEYS.access),
        store.get(KEYS.refresh),
        store.get(KEYS.user),
        store.get('uposhom.onboarded'),
        store.get(KEYS.devices),
        store.get(KEYS.saved),
      ]);
      set({
        accessToken: access,
        refreshToken: refresh,
        user: user ? (JSON.parse(user) as SessionUser) : null,
        onboarded: onboarded === '1',
        deviceTokens: devices ? (JSON.parse(devices) as Record<string, string>) : {},
        savedAccount: saved ? (JSON.parse(saved) as SavedAccount) : null,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  setSession: async ({ token, refreshToken, user, deviceToken }) => {
    const msisdn = localMsisdn(user.msisdn);
    const savedAccount: SavedAccount = { msisdn, name: user.name ?? null, role: user.role };
    const deviceTokens = deviceToken
      ? { ...get().deviceTokens, [msisdn]: deviceToken }
      : get().deviceTokens;
    await store.set(KEYS.access, token);
    if (refreshToken) await store.set(KEYS.refresh, refreshToken);
    await store.set(KEYS.user, JSON.stringify(user));
    await store.set(KEYS.saved, JSON.stringify(savedAccount));
    if (deviceToken) await store.set(KEYS.devices, JSON.stringify(deviceTokens));
    set({
      accessToken: token,
      refreshToken: refreshToken ?? get().refreshToken,
      user,
      savedAccount,
      deviceTokens,
      pendingAuth: null,
    });
  },

  setPendingAuth: (p) => set({ pendingAuth: p }),

  forgetAccount: async () => {
    const msisdn =
      get().savedAccount?.msisdn ?? (get().user ? localMsisdn(get().user!.msisdn) : null);
    const deviceTokens = { ...get().deviceTokens };
    if (msisdn) delete deviceTokens[msisdn];
    await store.del(KEYS.saved);
    await store.set(KEYS.devices, JSON.stringify(deviceTokens));
    set({ savedAccount: null, deviceTokens });
  },

  setTokens: async (token, refreshToken) => {
    await store.set(KEYS.access, token);
    if (refreshToken) await store.set(KEYS.refresh, refreshToken);
    set({ accessToken: token, refreshToken: refreshToken ?? get().refreshToken });
  },

  setPendingAccountType: (t) => set({ pendingAccountType: t }),

  setOnboarded: async (v) => {
    await store.set('uposhom.onboarded', v ? '1' : '0');
    set({ onboarded: v });
  },

  clear: async () => {
    await Promise.all([
      store.del(KEYS.access),
      store.del(KEYS.refresh),
      store.del(KEYS.user),
      store.del('uposhom.onboarded'),
    ]);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      onboarded: false,
      pendingAccountType: null,
      pendingAuth: null,
      // deviceTokens and savedAccount stay: signing back in on this phone needs no SMS code.
    });
  },
}));
