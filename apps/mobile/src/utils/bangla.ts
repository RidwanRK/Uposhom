/**
 * Display formatting for numbers, clock times and money. Everything here follows the app language
 * (src/i18n/lang): Bangla digits and part-of-day words in Bangla, Latin digits and AM/PM in English.
 * The `Bn` suffixes are historical (the app was Bangla-only); the names were kept so call sites did
 * not change.
 */
import { getLang } from '../i18n/lang';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Latin digits to the app language's digits: 08:30 is ০৮:৩০ in Bangla, unchanged in English. */
export function toBn(value: string | number): string {
  const s = String(value);
  return getLang() === 'en' ? s : s.replace(/\d/g, (d) => BN_DIGITS.charAt(Number(d)));
}

/** Bangla digits to Latin digits, for input fields and the API. */
export function toLatinDigits(value: string): string {
  return value.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export type Bucket = 'morning' | 'noon' | 'evening' | 'night';

/** Part of day for a 24 hour clock hour in Asia/Dhaka. Used for words and for timeline buckets. */
export function bucketOfHour(hour24: number): Bucket {
  if (hour24 >= 4 && hour24 < 12) return 'morning';
  if (hour24 >= 12 && hour24 < 16) return 'noon';
  if (hour24 >= 16 && hour24 < 20) return 'evening';
  return 'night';
}

const BUCKET_WORDS: Record<'bn' | 'en', Record<Bucket, string>> = {
  bn: { morning: 'সকাল', noon: 'দুপুর', evening: 'বিকাল', night: 'রাত' },
  en: { morning: 'Morning', noon: 'Noon', evening: 'Afternoon', night: 'Night' },
};

/** Part-of-day word in the app language. */
export function bucketWord(bucket: Bucket): string {
  return BUCKET_WORDS[getLang()][bucket];
}

/**
 * One format everywhere. Bangla: a part-of-day word and Bangla digits, never Latin AM/PM
 * (08:30 is 'সকাল ০৮:৩০', 20:30 is 'রাত ০৮:৩০'). English: '8:30 AM', '8:30 PM'.
 */
export function formatClockBn(hour24: number, minute: number): string {
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  if (getLang() === 'en') return `${h12}:${pad2(minute)} ${hour24 < 12 ? 'AM' : 'PM'}`;
  return `${bucketWord(bucketOfHour(hour24))} ${toBn(pad2(h12))}:${toBn(pad2(minute))}`;
}

/** '08:30' (24h, as stored for meal times) to 'সকাল ০৮:৩০' / '8:30 AM'. */
export function formatHHmmBn(hhmm: string): string {
  const [h = '0', m = '0'] = hhmm.split(':');
  return formatClockBn(Number(h), Number(m));
}

/** ৳৫.০০ / ৳5.00 */
export function formatMoneyBn(amount: number | string, decimals = 2): string {
  const n = typeof amount === 'string' ? Number(amount) : amount;
  return `৳${toBn(n.toFixed(decimals))}`;
}

export function formatPercentBn(n: number): string {
  return `${toBn(Math.round(n))}%`;
}

/** Appends a parenthetical English hint in Bangla mode without duplicating it in English mode. */
export function bilingualLabel(translated: string, englishHint: string): string {
  return getLang() === 'en' ? translated : `${translated} (${englishHint})`;
}
