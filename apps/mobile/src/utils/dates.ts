import { getLang } from '../i18n/lang';
import { bucketOfHour, formatClockBn, pad2, toBn, type Bucket } from './bangla';

/** Bangladesh has no daylight saving: Asia/Dhaka is always UTC+6. */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export const BN_WEEKDAYS = [
  'রবিবার',
  'সোমবার',
  'মঙ্গলবার',
  'বুধবার',
  'বৃহস্পতিবার',
  'শুক্রবার',
  'শনিবার',
];
export const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BN_WEEKDAYS_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Weekday and month names in the app language. */
const weekdays = () => (getLang() === 'en' ? EN_WEEKDAYS : BN_WEEKDAYS);
const months = () => (getLang() === 'en' ? EN_MONTHS : BN_MONTHS);

export interface DhakaParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

/** Wall-clock parts of an instant in Asia/Dhaka, independent of the phone's timezone. */
export function dhakaParts(input: Date | string | number): DhakaParts {
  const d = new Date(input);
  const s = new Date(d.getTime() + DHAKA_OFFSET_MS);
  return {
    year: s.getUTCFullYear(),
    month: s.getUTCMonth() + 1,
    day: s.getUTCDate(),
    hour: s.getUTCHours(),
    minute: s.getUTCMinutes(),
    weekday: s.getUTCDay(),
  };
}

/** 'yyyy-mm-dd' in Asia/Dhaka. */
export function dhakaDateKey(input: Date | string | number): string {
  const p = dhakaParts(input);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** 'শনিবার, ২১ নভেম্বর ২০২৬' / 'Saturday, 21 November 2026' */
export function formatDateBn(input: Date | string | number): string {
  const p = dhakaParts(input);
  return `${weekdays()[p.weekday]}, ${toBn(p.day)} ${months()[p.month - 1]} ${toBn(p.year)}`;
}

/** '২১ নভেম্বর ২০২৬' / '21 November 2026' */
export function formatShortDateBn(input: Date | string | number): string {
  const p = dhakaParts(input);
  return `${toBn(p.day)} ${months()[p.month - 1]} ${toBn(p.year)}`;
}

/** 'সকাল ০৮:৩০' / '8:30 AM' for an ISO instant. */
export function formatTimeBn(input: Date | string | number): string {
  const p = dhakaParts(input);
  return formatClockBn(p.hour, p.minute);
}

export function bucketOfInstant(input: Date | string | number): Bucket {
  return bucketOfHour(dhakaParts(input).hour);
}

/** '2026-11' to 'নভেম্বর ২০২৬' / 'November 2026' */
export function formatMonthKeyBn(key: string): string {
  const [y = '0', m = '1'] = key.split('-');
  return `${months()[Number(m) - 1] ?? ''} ${toBn(y)}`;
}

/** '২ ঘণ্টা আগে' / '2 hours ago' style relative time. */
export function relativeAgoBn(
  input: Date | string | number,
  now: Date | number = Date.now(),
): string {
  const diffMin = Math.max(
    0,
    Math.round((new Date(now).getTime() - new Date(input).getTime()) / 60000),
  );
  const en = getLang() === 'en';
  if (diffMin < 1) return en ? 'just now' : 'এইমাত্র';
  if (diffMin < 60) return en ? `${diffMin} min ago` : `${toBn(diffMin)} মিনিট আগে`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return en ? `${hours} ${plural(hours, 'hour')} ago` : `${toBn(hours)} ঘণ্টা আগে`;
  const days = Math.floor(hours / 24);
  return en ? `${days} ${plural(days, 'day')} ago` : `${toBn(days)} দিন আগে`;
}

const plural = (n: number, word: string) => (n === 1 ? word : `${word}s`);

/** 'xx মিনিট' / 'x ঘণ্টা y মিনিট' (English: '45 min', '2 h 10 min') for an overdue duration. */
export function durationBn(minutes: number): string {
  const en = getLang() === 'en';
  const min = (n: number) => (en ? `${n} min` : `${toBn(n)} মিনিট`);
  const hr = (n: number) => (en ? `${n} h` : `${toBn(n)} ঘণ্টা`);
  if (minutes < 60) return min(minutes);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? hr(h) : `${hr(h)} ${min(m)}`;
}

/** 'শনি' / 'Sat' in Dhaka, for the Schedule tab's day strip. */
export function weekdayShort(input: Date | string | number): string {
  const short = getLang() === 'en' ? EN_WEEKDAYS_SHORT : BN_WEEKDAYS_SHORT;
  return short[dhakaParts(input).weekday] ?? '';
}

/** Noon in Dhaka on 'yyyy-mm-dd': an instant safely inside that day, for formatting it. */
export function dateKeyInstant(key: string): number {
  return new Date(`${key}T12:00:00+06:00`).getTime();
}

/** The 'yyyy-mm-dd' `days` days after (or, negative, before) another Dhaka date. */
export function shiftDateKey(key: string, days: number): string {
  return dhakaDateKey(dateKeyInstant(key) + days * 86_400_000);
}
