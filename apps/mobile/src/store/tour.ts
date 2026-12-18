import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isMainGuide, MAIN_GUIDES, stepsOf, type GuideId } from '../data/guides';

/** The step before the first one: the main guide's welcome card. */
export const WELCOME = -1;

export interface ActiveGuide {
  guide: GuideId;
  /** The account (user id) it runs for. */
  account: string;
  /** WELCOME, a step, or one past the last step (the main guide's closing card). */
  index: number;
  /** Which way the last move went, so a step whose button is missing is passed in the same way. */
  forward: boolean;
  /** At least one card has been on screen. Until then nothing is dimmed or blocked. */
  shown: boolean;
}

/**
 * The button guide: what each account on this phone has already been shown (stored), and the guide
 * running now (memory only). It opens by itself only for an account made on this phone (`joined`);
 * anyone who already had one, on this phone or another, finds it under "How to use the app".
 */
interface TourState {
  hydrated: boolean;
  /** Accounts that signed up, or were connected with a family code, on this phone. */
  joined: string[];
  /** Finished or closed guides by account. */
  done: Record<string, GuideId[]>;
  active: ActiveGuide | null;
  /** Guides that found none of their buttons: not tried again until the app's next start. */
  missed: GuideId[];
  /** "How to use the app" was tapped: the main guide starts as soon as its first screen is open. */
  replaying: boolean;

  /** A new account was just made here: its guide opens on its first screen. */
  join: (account: string) => void;
  start: (guide: GuideId, account: string) => void;
  /** A card is on screen. */
  markShown: () => void;
  next: () => void;
  back: () => void;
  /** Ends the guide and remembers it as seen. */
  finish: () => void;
  /** Something else took the screen (an alarm, a notification): ends it, to be offered again. */
  interrupt: () => void;
  /** Forgets what this account has seen, so everything runs again. */
  replay: (account: string) => void;
}

export const useTour = create<TourState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      joined: [],
      done: {},
      active: null,
      missed: [],
      replaying: false,

      join: (account) => {
        if (!get().joined.includes(account)) set({ joined: [...get().joined, account] });
      },

      start: (guide, account) => {
        // Asked for by name: no welcome card in between.
        const index = isMainGuide(guide) && !get().replaying ? WELCOME : 0;
        set({
          active: { guide, account, index, forward: true, shown: false },
          replaying: false,
        });
      },

      markShown: () => {
        const a = get().active;
        if (a && !a.shown) set({ active: { ...a, shown: true } });
      },

      next: () => {
        const a = get().active;
        if (!a) return;
        const index = a.index + 1;
        const last = stepsOf(a.guide).length;
        // The main guide has one card more than it has steps: the closing one.
        if (index < last || (index === last && isMainGuide(a.guide) && a.shown)) {
          set({ active: { ...a, index, forward: true } });
        } else if (a.shown) {
          get().finish();
        } else {
          set({ active: null, missed: [...get().missed, a.guide] });
        }
      },

      back: () => {
        const a = get().active;
        if (a && a.index > 0) set({ active: { ...a, index: a.index - 1, forward: false } });
      },

      finish: () => {
        const a = get().active;
        if (!a) return;
        const seen = get().done[a.account] ?? [];
        set({
          active: null,
          done: {
            ...get().done,
            [a.account]: seen.includes(a.guide) ? seen : [...seen, a.guide],
          },
        });
      },

      interrupt: () => set({ active: null }),

      replay: (account) =>
        set({
          active: null,
          missed: [],
          replaying: true,
          done: { ...get().done, [account]: [] },
        }),
    }),
    {
      name: 'uposhom.tour',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ joined: s.joined, done: s.done }),
      // Also when nothing could be read: then no guide opens by itself.
      onRehydrateStorage: () => () => useTour.setState({ hydrated: true }),
    },
  ),
);

/**
 * Whether a guide may open now: the main one for a new account, or when it was asked for. A screen's
 * own guide follows only after the main one, so someone who never had that is not met by these.
 */
export function canStart(
  s: Pick<TourState, 'hydrated' | 'joined' | 'done' | 'active' | 'missed' | 'replaying'>,
  guide: GuideId,
  account: string | undefined,
): boolean {
  if (!s.hydrated || !account || s.active || s.missed.includes(guide)) return false;
  const seen = s.done[account] ?? [];
  if (seen.includes(guide)) return false;
  if (isMainGuide(guide)) return s.replaying || s.joined.includes(account);
  return MAIN_GUIDES.some((m) => seen.includes(m));
}
