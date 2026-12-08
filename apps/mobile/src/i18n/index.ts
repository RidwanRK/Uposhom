import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { toBn } from '../utils/bangla';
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

/** Arrays such as the Premium perk list; `vars` fills their {{placeholders}}. */
export function trList(
  key: 'premium.perks' | 'premium.pharmacyPerks' | 'legal.termsBody' | 'legal.privacyBody',
  vars?: Record<string, string | number>,
): string[] {
  const v = (i18next.t as unknown as (k: string, o?: object) => unknown)(key, {
    ...vars,
    returnObjects: true,
  });
  return Array.isArray(v) ? (v as string[]) : [];
}

/** Keys with a `…One` twin: English reads "1 medicine" but "2 medicines". */
type CountKey = { [K in TKey]: `${K}One` extends TKey ? K : never }[TKey];

/** A sentence with a count `n` (shown in the app's digits): the key's `…One` twin when n is 1. */
export function tCount(
  t: TFn,
  key: CountKey,
  n: number,
  vars?: Record<string, string | number>,
): string {
  return t((n === 1 ? `${key}One` : key) as TKey, { ...vars, n: toBn(n) });
}

export { bn, en, getLang };
export type { TKey, Lang };
