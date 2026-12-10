import { getLang } from '../i18n/lang';
import { toBn } from './bangla';

/** Words of the catalogue's forms ('Tablet (Extended Release)', 'Oral Suspension', ...). */
const FORM_WORD_BN: Record<string, string> = {
  tablet: 'ট্যাবলেট',
  capsule: 'ক্যাপসুল',
  syrup: 'সিরাপ',
  suspension: 'সাসপেনশন',
  solution: 'দ্রবণ',
  injection: 'ইনজেকশন',
  infusion: 'ইনফিউশন',
  drop: 'ড্রপ',
  drops: 'ড্রপ',
  cream: 'ক্রিম',
  ointment: 'মলম',
  inhaler: 'ইনহেলার',
  sachet: 'স্যাশে',
  gel: 'জেল',
  lotion: 'লোশন',
  spray: 'স্প্রে',
  powder: 'পাউডার',
  suppository: 'সাপোজিটরি',
  shampoo: 'শ্যাম্পু',
  mouthwash: 'মাউথওয়াশ',
  patch: 'প্যাচ',
  granules: 'দানা',
  emulsion: 'ইমালশন',
  liquid: 'তরল',
  paste: 'পেস্ট',
  oral: 'মুখে খাওয়ার',
  ophthalmic: 'চোখের',
  eye: 'চোখের',
  nasal: 'নাকের',
  ear: 'কানের',
  pediatric: 'শিশুদের',
  topical: 'ত্বকে লাগানোর',
  vaginal: 'যোনিপথের',
  rectal: 'পায়ুপথের',
  scalp: 'মাথার ত্বকের',
  chewable: 'চিবিয়ে খাওয়ার',
  dispersible: 'পানিতে গোলানো',
  effervescent: 'পানিতে গোলানো',
  inhalation: 'শ্বাসে নেওয়ার',
  sublingual: 'জিভের নিচে রাখার',
  hand: 'হাতের',
  rub: 'রাব',
  or: 'অথবা',
  extended: 'এক্সটেন্ডেড',
  delayed: 'ডিলেড',
  sustained: 'সাসটেইনড',
  controlled: 'কন্ট্রোলড',
  modified: 'মডিফায়েড',
  timed: 'টাইমড',
  prolonged: 'প্রোলংড',
  immediate: 'ইমিডিয়েট',
  release: 'রিলিজ',
  enteric: 'এন্টেরিক',
  coated: 'কোটেড',
};

/** One form phrase in Bangla, word by word; null when a word is not known. */
function formPhraseBn(phrase: string): string | null {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    // Route abbreviations (IM/IV, SC, MUPS) stay as printed.
    if (/^[A-Z][A-Z/]*$/.test(w)) {
      out.push(w);
      continue;
    }
    const bn = FORM_WORD_BN[w.toLowerCase()];
    if (!bn) return null;
    out.push(bn);
  }
  return out.length ? out.join(' ') : null;
}

/**
 * 'Tablet' to 'ট্যাবলেট', 'Tablet (Extended Release)' to 'ট্যাবলেট (এক্সটেন্ডেড রিলিজ)', 'Powder for
 * Suspension' to 'সাসপেনশন বানানোর পাউডার' in Bangla; unchanged in English. A form with a word we do
 * not know passes through as printed.
 */
export function formStrengthFormBn(form: string | undefined): string {
  if (!form) return '';
  if (getLang() === 'en') return form;
  const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(form.trim());
  const main = m ? m[1]! : form.trim();
  const extra = m ? m[2]! : null;
  const forParts = /^(.+?)\s+for\s+(.+)$/i.exec(main);
  const mainBn = forParts
    ? (() => {
        const what = formPhraseBn(forParts[1]!);
        const purpose = formPhraseBn(forParts[2]!);
        return what && purpose ? `${purpose} বানানোর ${what}` : null;
      })()
    : formPhraseBn(main);
  const extraBn = extra === null ? '' : formPhraseBn(extra);
  if (!mainBn || extraBn === null) return form;
  return extra === null ? mainBn : `${mainBn} (${extraBn})`;
}

const UNIT_BN: Record<string, string> = {
  mg: 'মি.গ্রা.',
  mcg: 'মাইক্রোগ্রাম',
  ml: 'মি.লি.',
  g: 'গ্রাম',
  iu: 'আইইউ',
};
const UNIT = /(mcg|mg|ml|iu|g)\b/gi;

/**
 * '500mg+65mg' to '৫০০+৬৫ মি.গ্রা.' (one unit, said once); '120mg/5ml' to '১২০ মি.গ্রা./৫ মি.লি.'
 * (each amount keeps its own unit). Unchanged in English.
 */
export function strengthBn(strength: string | undefined): string {
  if (!strength) return '';
  if (getLang() === 'en') return strength;
  const s = strength.replace(/\s+/g, '');
  const units = [...new Set(s.toLowerCase().match(UNIT) ?? [])];
  if (units.length <= 1) {
    const numbers = s.replace(UNIT, '');
    const unit = units[0] ? (UNIT_BN[units[0]] ?? units[0]) : '';
    return `${toBn(numbers)}${unit ? ` ${unit}` : ''}`;
  }
  // Mixed units (a dose per volume): put each unit right after its own number.
  return toBn(s.replace(UNIT, (u) => ` ${UNIT_BN[u.toLowerCase()] ?? u}`)).trim();
}

/** 'ট্যাবলেট • ৫০০+৬৫ মি.গ্রা.' / 'Tablet • 500mg+65mg' (design.md 6.1 form and strength badge). */
export function formAndStrengthBn(form: string | undefined, strength: string | undefined): string {
  return [formStrengthFormBn(form), strengthBn(strength)].filter(Boolean).join(' • ');
}

export interface MedicineNames {
  /** The name to show large. */
  primary: string;
  /** Shown smaller under it, when there is one. */
  secondary?: string;
}

/**
 * How a medicine's name is shown. Bangla: the Bangla name, with the English name (as printed on the
 * strip) underneath. English: the English name only.
 */
export function medicineNames(nameEn: string, nameBn?: string | null): MedicineNames {
  if (getLang() === 'en' || !nameBn || nameBn === nameEn) return { primary: nameEn };
  return { primary: nameBn, secondary: nameEn };
}

/**
 * Savings between two indicative prices, rounded; null if not cheaper or either price is unknown
 * (0). Never claims bioequivalence.
 */
export function savingPercent(original: number, alt: number): number | null {
  if (!(original > 0) || !(alt > 0) || alt >= original) return null;
  return Math.round(((original - alt) / original) * 100);
}
