import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { bn, type TKey } from './bn';
import { en } from './en';
import { DEFAULT_LANG, getLang, setCurrentLang, type Lang } from './lang';

// Bangla is the default; English can be chosen in Settings (stored per device, see store/settings).
if (!i18next.isInitialized) {
  void i18next.use(initReactI18next).init({
    lng: DEFAULT_LANG,
    fallbackLng: 'bn',
    resources: { bn: { translation: bn }, en: { translation: en } },
    interpolation: { escapeValue: false },
    returnObjects: true,
  });
}

/** Switches the whole app's language. Screens using useT()/useLang() re-render. */
export async function changeLanguage(lang: Lang): Promise<void> {
  setCurrentLang(lang);
  if (i18next.language !== lang) await i18next.changeLanguage(lang);
}

export type TFn = (key: TKey, vars?: Record<string, string | number>) => string;

/** Typed translation hook: a mistyped key is a compile error. Re-renders on language change. */
export function useT(): TFn {
  const { t } = useTranslation();
  return (key, vars) => (t as unknown as (k: string, o?: object) => string)(key, vars);
}

/** The current language, re-rendering the caller when it changes. */
export function useLang(): Lang {
  const { i18n } = useTranslation();
  return i18n.language === 'en' ? 'en' : 'bn';
}

/** Same, outside React (notifications, background handlers). */
export const tr: TFn = (key, vars) =>
  (i18next.t as unknown as (k: string, o?: object) => string)(key, vars);

/** Arrays such as the Premium perk list. */
export function trList(
  key: 'premium.perks' | 'premium.pharmacyPerks' | 'legal.termsBody' | 'legal.privacyBody',
): string[] {
  const v = (i18next.t as unknown as (k: string, o?: object) => unknown)(key, {
    returnObjects: true,
  });
  return Array.isArray(v) ? (v as string[]) : [];
}

export { bn, en, getLang };
export type { TKey, Lang };
