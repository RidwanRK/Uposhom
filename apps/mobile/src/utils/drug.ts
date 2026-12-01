import { getLang } from '../i18n/lang';
import { toBn } from './bangla';

const FORM_BN: Record<string, string> = {
  tablet: 'ট্যাবলেট',
  capsule: 'ক্যাপসুল',
  syrup: 'সিরাপ',
  suspension: 'সাসপেনশন',
  injection: 'ইনজেকশন',
  drops: 'ড্রপ',
  cream: 'ক্রিম',
  ointment: 'মলম',
  inhaler: 'ইনহেলার',
  sachet: 'স্যাশে',
};

/** 'Tablet' to 'ট্যাবলেট' in Bangla; unchanged in English. Unknown forms pass through. */
export function formStrengthFormBn(form: string | undefined): string {
  if (!form) return '';
  if (getLang() === 'en') return form;
  return FORM_BN[form.toLowerCase().trim()] ?? form;
}

/** '500mg+65mg' to '৫০০+৬৫ মি.গ্রা.' in Bangla; unchanged ('500mg+65mg') in English. */
export function strengthBn(strength: string | undefined): string {
  if (!strength) return '';
  if (getLang() === 'en') return strength;
  const units = [...new Set(strength.toLowerCase().match(/mg|mcg|ml|g|iu/g) ?? [])];
  const numbers = strength.replace(/(mg|mcg|ml|iu|g)/gi, '').replace(/\s+/g, '');
  const unit =
    units.length === 0
      ? ''
      : units
          .map(
            (u) =>
              ({ mg: 'মি.গ্রা.', mcg: 'মাইক্রোগ্রাম', ml: 'মি.লি.', g: 'গ্রাম', iu: 'আইইউ' })[u] ?? u,
          )
          .join(' ');
  return `${toBn(numbers)}${unit ? ` ${unit}` : ''}`;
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
