/**
 * The app's current language, readable from anywhere (formatters, notifications, the API client)
 * without importing React or i18next. src/i18n/index.ts keeps it in sync with i18next.
 */
export type Lang = 'bn' | 'en';

export const LANGS: readonly Lang[] = ['bn', 'en'];
export const DEFAULT_LANG: Lang = 'bn';

let current: Lang = DEFAULT_LANG;

export function getLang(): Lang {
  return current;
}

export function isLang(v: unknown): v is Lang {
  return v === 'bn' || v === 'en';
}

/** Internal: called by changeLanguage() in src/i18n/index.ts. Tests may call it directly. */
export function setCurrentLang(lang: Lang): void {
  current = lang;
}
