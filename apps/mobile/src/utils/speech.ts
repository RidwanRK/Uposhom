/** Bangla script block (U+0980 to U+09FF). */
const BANGLA = /[ঀ-৿]/;

/**
 * The text-to-speech language for a piece of text: Bangla when it has any Bangla letters, English
 * otherwise. Server text (questions, answers) can be Bangla even while the app is in English, so the
 * language comes from the text itself, not the app setting.
 */
export function speechLanguage(text: string): 'bn-BD' | 'en-US' {
  return BANGLA.test(text) ? 'bn-BD' : 'en-US';
}

/**
 * Text as it should be read aloud: trailing ellipses ("বলুন...") and runs of whitespace are dropped so
 * the voice does not pause oddly or read the dots.
 */
export function speakableText(text: string): string {
  return text
    .replace(/(\.{2,}|…)\s*$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}
