import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { changeLanguage } from '../i18n';
import { DEFAULT_LANG, isLang, type Lang } from '../i18n/lang';
import { DEFAULT_THEME, applyThemeMode, type ThemeMode } from '../theme/colors';

/** Per-device preferences. Not sensitive, so plain storage is fine. */
interface SettingsState {
  /** App language (Bangla by default). Applied to i18next on change and on start-up. */
  language: Lang;
  /** Night or light appearance. Night is the default. */
  theme: ThemeMode;
  /** Larger-text option (design.md Screen 15). */
  largeText: boolean;
  /** Active dependent profile shown on Home. */
  activeProfileId: string | null;
  setLanguage: (lang: Lang) => void;
  setTheme: (mode: ThemeMode) => void;
  setLargeText: (v: boolean) => void;
  setActiveProfileId: (id: string | null) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      language: DEFAULT_LANG,
      theme: DEFAULT_THEME,
      largeText: false,
      activeProfileId: null,
      setLanguage: (language) => {
        set({ language });
        void changeLanguage(language);
      },
      setTheme: (theme) => {
        // The palette changes first, so components repainting for the new value read the new colours.
        applyThemeMode(theme);
        set({ theme });
      },
      setLargeText: (largeText) => set({ largeText }),
      setActiveProfileId: (activeProfileId) => set({ activeProfileId }),
    }),
    {
      name: 'uposhom.settings',
      storage: createJSONStorage(() => AsyncStorage),
      // Older installs have no stored language: they keep Bangla.
      onRehydrateStorage: () => (state) => {
        applyThemeMode(state?.theme === 'light' ? 'light' : DEFAULT_THEME);
        void changeLanguage(state && isLang(state.language) ? state.language : DEFAULT_LANG);
      },
    },
  ),
);

/** True once the stored settings (and so the language) have been loaded. */
export function settingsHydrated(): boolean {
  return useSettings.persist.hasHydrated();
}

export const TEXT_SCALE_LARGE = 1.2;
