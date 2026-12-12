import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { SessionUser } from '@uposhom/shared';
import { useCart } from './cart';
import { useStockReview } from './stockReview';

/**
 * Tokens live in expo-secure-store (Android Keystore backed), never in plain storage.
 * The JWT only carries our own ids: no email, no phone number and no Applink subscriberId.
 */
const KEYS = {
  access: 'uposhom.access',
  refresh: 'uposhom.refresh',
  user: 'uposhom.user',
  // These two outlive sign-out on purpose: they are how "sign back in" skips the emailed code.
  // New key names: the old ones were keyed by phone number, which no longer signs anyone in.
  devices: 'uposhom.deviceTokens.v2',
  saved: 'uposhom.savedAccount.v2',
} as const;

/** The last account signed in on this phone, offered first on the sign-in screen. */
export interface SavedAccount {
  /** Lower-cased. */
  email: string;
  name: string | null;
  role: SessionUser['role'];
}

/**
 * A sign-up, new-device sign-in or reset waiting for its emailed code. Memory only (never stored):
 * it holds the typed password, which the server needs again with the code.
 */
export type PendingAuth =
  | {
      mode: 'signup';
      email: string;
      password: string;
      name: string;
      accountType: 'INDIVIDUAL' | 'PHARMACY';
    }
  | { mode: 'login'; email: string; password: string }
  | { mode: 'reset'; email: string; password: string };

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
  /** Per email: the server's proof that this phone passed a code for that account. */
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
  /** Merges server-side changes into the signed-in user, e.g. the number bound by Premium. */
  updateUser: (patch: Partial<SessionUser>) => Promise<void>;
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
      const savedAccount = saved ? (JSON.parse(saved) as SavedAccount) : null;
      const sessionUser = user ? (JSON.parse(user) as SessionUser) : null;
      // A session from before email sign-in (no email on the user) is dropped: sign in again. A
      // member's connected phone has no email by design and is kept.
      const current =
        sessionUser?.email || sessionUser?.role === 'FAMILY_MEMBER' ? sessionUser : null;
      set({
        accessToken: current ? access : null,
        refreshToken: current ? refresh : null,
        user: current,
        onboarded: onboarded === '1',
        deviceTokens: devices ? (JSON.parse(devices) as Record<string, string>) : {},
        savedAccount: savedAccount?.email ? savedAccount : null,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  setSession: async ({ token, refreshToken, user, deviceToken }) => {
    const email = (user.email ?? '').toLowerCase();
    const savedAccount: SavedAccount | null = email
      ? { email, name: user.name ?? null, role: user.role }
      : null;
    const deviceTokens =
      deviceToken && email ? { ...get().deviceTokens, [email]: deviceToken } : get().deviceTokens;
    await store.set(KEYS.access, token);
    if (refreshToken) await store.set(KEYS.refresh, refreshToken);
    await store.set(KEYS.user, JSON.stringify(user));
    if (savedAccount) await store.set(KEYS.saved, JSON.stringify(savedAccount));
    if (deviceToken) await store.set(KEYS.devices, JSON.stringify(deviceTokens));
    set({
      accessToken: token,
      refreshToken: refreshToken ?? get().refreshToken,
      user,
      savedAccount: savedAccount ?? get().savedAccount,
      deviceTokens,
      pendingAuth: null,
    });
  },

  updateUser: async (patch) => {
    const user = get().user;
    if (!user) return;
    const next = { ...user, ...patch };
    await store.set(KEYS.user, JSON.stringify(next));
    set({ user: next });
  },

  setPendingAuth: (p) => set({ pendingAuth: p }),

  forgetAccount: async () => {
    const email = get().savedAccount?.email ?? get().user?.email?.toLowerCase() ?? null;
    const deviceTokens = { ...get().deviceTokens };
    if (email) delete deviceTokens[email];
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
    useCart.getState().reset();
    useStockReview.getState().clear();
    await Promise.all([store.del(KEYS.access), store.del(KEYS.refresh), store.del(KEYS.user)]);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      pendingAccountType: null,
      pendingAuth: null,
      // deviceTokens and savedAccount stay: signing back in on this phone needs no emailed code.
      // `onboarded` stays too: permissions and battery settings belong to the phone, not the account,
      // so signing in again never walks through them a second time.
    });
  },
}));
