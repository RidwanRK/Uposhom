/**
 * Wording for the router's schedule answers, in the app's language. Read-only: it phrases the doses
 * the server scheduled and never works out a dose of its own. The answer is also read aloud, so no
 * stored code (PC, SCHEDULED) or empty bracket may reach it.
 */

import type { DoseEventInfo } from './schedule-agent.js';

export type ReplyLang = 'bn' | 'en';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function toBnDigits(s: string | number): string {
  return String(s).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/** Digits in the reply's language. */
function digits(n: string | number, lang: ReplyLang): string {
  return lang === 'bn' ? toBnDigits(n) : String(n);
}

/** The app's part-of-day words (apps/mobile/src/utils/bangla.ts), so both read the same. */
function partOfDayBn(hour24: number): string {
  if (hour24 >= 4 && hour24 < 12) return 'সকাল';
  if (hour24 >= 12 && hour24 < 16) return 'দুপুর';
  if (hour24 >= 16 && hour24 < 20) return 'বিকাল';
  return 'রাত';
}

/** '21:00' to 'রাত ০৯:০০' / '9:00 PM', as the app writes times. A time already worded is kept. */
export function formatDueTime(hhmm: string, lang: ReplyLang): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return hhmm;
  const hour = Number(m[1]);
  const minute = m[2] ?? '00';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  if (lang === 'en') return `${h12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
  return `${partOfDayBn(hour)} ${toBnDigits(String(h12).padStart(2, '0'))}:${toBnDigits(minute)}`;
}

const MEAL: Record<ReplyLang, Map<string, string>> = {
  bn: new Map([
    ['AC', 'খাবার আগে'],
    ['PC', 'খাবার পর'],
    ['WITH_MEAL', 'খাবারের সাথে'],
    ['NONE', ''],
    ['BEFORE_SLEEP', 'ঘুমানোর আগে'],
    ['AFTER_WAKING', 'ঘুম থেকে উঠে'],
  ]),
  en: new Map([
    ['AC', 'before food'],
    ['PC', 'after food'],
    ['WITH_MEAL', 'with food'],
    ['NONE', ''],
    ['BEFORE_SLEEP', 'before sleep'],
    ['AFTER_WAKING', 'after waking up'],
  ]),
};

/** A meal code in words; '' for NONE. Words already given (the sample fetcher) are kept. */
export function formatMeal(relation: string, lang: ReplyLang): string {
  return MEAL[lang].get(relation) ?? relation;
}

const STATUS: Record<ReplyLang, Record<DoseEventInfo['status'], string>> = {
  bn: {
    SCHEDULED: 'বাকি',
    SNOOZED: 'পরে মনে করাব',
    TAKEN: 'খাওয়া হয়েছে',
    MISSED: 'মিস হয়েছে',
    SKIPPED: 'বাদ দেওয়া হয়েছে',
  },
  en: {
    SCHEDULED: 'pending',
    SNOOZED: 'will remind later',
    TAKEN: 'taken',
    MISSED: 'missed',
    SKIPPED: 'skipped',
  },
};

export function formatDoseStatus(status: DoseEventInfo['status'], lang: ReplyLang): string {
  return STATUS[lang][status];
}

/** 'Napa 500mg, রাত ০৯:০০, খাবার পর': the name, then whichever of strength, time and meal exist. */
export function describeDose(d: DoseEventInfo, lang: ReplyLang): string {
  const name = d.dosageStrength.trim() ? `${d.brandName} ${d.dosageStrength.trim()}` : d.brandName;
  return [name, formatDueTime(d.dueTimeDhaka, lang), formatMeal(d.mealRelation, lang)]
    .filter((part) => part.trim())
    .join(', ');
}

function numbered(lines: string[], lang: ReplyLang): string {
  return lines.map((line, i) => `${digits(i + 1, lang)}. ${line}`).join('\n');
}

const isOpen = (d: DoseEventInfo) => d.status === 'SCHEDULED' || d.status === 'SNOOZED';

/** "পরের ওষুধ কখন?" / "When is my next medicine?" */
export function nextDoseReply(next: DoseEventInfo | null, lang: ReplyLang): string {
  if (!next) {
    return lang === 'en'
      ? 'You have no more medicines scheduled for now.'
      : 'আপাতত আপনার আর কোনো ওষুধ নির্ধারিত নেই।';
  }
  return lang === 'en'
    ? `Your next medicine: ${describeDose(next, lang)}.`
    : `আপনার পরবর্তী ওষুধ: ${describeDose(next, lang)}।`;
}

/** "আজ কোন ওষুধ বাকি?" / "Which medicines are left today?": only doses not taken, snoozed included. */
export function leftTodayReply(today: DoseEventInfo[], lang: ReplyLang): string {
  const open = today.filter(isOpen);
  if (open.length === 0) {
    return lang === 'en' ? 'No more medicines left today.' : 'আজ আর কোনো ওষুধ বাকি নেই।';
  }
  const list = numbered(
    open.map((d) => describeDose(d, lang)),
    lang,
  );
  return lang === 'en'
    ? `${open.length} more ${open.length === 1 ? 'medicine' : 'medicines'} left today:\n${list}`
    : `আজ আর ${toBnDigits(open.length)}টি ওষুধ বাকি আছে:\n${list}`;
}

/** "আজকের ওষুধ কি কি?": every dose of today, with where each one stands. */
export function todayDosesReply(today: DoseEventInfo[], lang: ReplyLang): string {
  if (today.length === 0) {
    return lang === 'en'
      ? 'No medicines are scheduled for today.'
      : 'আজকের জন্য কোনো ওষুধের শিডিউল পাওয়া যায়নি।';
  }
  const list = numbered(
    today.map((d) => `${describeDose(d, lang)} (${formatDoseStatus(d.status, lang)})`),
    lang,
  );
  return lang === 'en' ? `Today's medicines:\n${list}` : `আজকের নির্ধারিত ওষুধের তালিকা:\n${list}`;
}

/**
 * Today's doses for the model's instructions, so a free question about the person's medicines
 * ("নাপা কি খাবারের আগে খাব?") is answered from their own schedule. Written in English for the
 * model; it answers in the reply language. null: the schedule could not be read.
 */
export function doseContextForModel(today: DoseEventInfo[] | null): string {
  if (today === null) {
    return "You cannot see the person's medicine schedule right now. If they ask about their medicines, say so; never guess.";
  }
  if (today.length === 0) return 'The person has no medicines scheduled for today.';
  const lines = today
    .map((d) => `- ${describeDose(d, 'en')} (${formatDoseStatus(d.status, 'en')})`)
    .join('\n');
  return (
    `The person's medicines scheduled for today (Bangladesh time), from their own records:\n${lines}\n` +
    'When they ask about their medicines, answer only from this list. Never invent a medicine, dose ' +
    'or time that is not in it.'
  );
}
