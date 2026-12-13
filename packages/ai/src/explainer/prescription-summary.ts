/**
 * Bilingual Prescription Summary Generator (Bangla + English)
 *
 * Produces a patient-friendly structured summary combining:
 * 1. Confirmed medicines (enriched with DGDA catalog & curated data/drug-info.json)
 * 2. Doctor's clinical notes (symptoms, diagnosis, vitals, investigations, advice, follow-up)
 *
 * Safety invariants:
 * - Every AI-generated overview (both Bangla and English) is validated against a strict
 *   numeric allowlist built solely from confirmed items and written clinical notes.
 * - Never fabricates diagnoses, symptoms, or dosage numbers; falls back to a deterministic
 *   bilingual template whenever the model is unavailable or fails numeric verification.
 */

import type {
  ConfirmItem,
  PrescriptionClinicalNotes,
  PrescriptionMedicineGuide,
  PrescriptionStructuredSummary,
} from '@uposhom/shared';
import { createOpenRouterClient } from '../client.js';
import { AI_CONFIG } from '../config.js';
import { extractAllowedNumbersFromItems, extractNumbers } from '../guards/numeric-guard.js';
import { matchBrand } from '../matching/brand-matcher.js';
import { parseVisionJson } from '../vision/openrouter-vision.js';
import {
  formatMealRelationInBangla,
  formatPatternInBangla,
  getDrugInfoForBrand,
} from './index.js';

export interface PrescriptionSummaryOptions {
  apiKey?: string;
  useModel?: boolean;
  /** Test hook to supply raw model output and exercise the numeric guard directly. */
  customResponse?: { overviewBn: string; overviewEn: string };
  now?: Date;
}

const EN_PURPOSE_BY_CLASS: Record<string, string> = {
  analgesic_antipyretic: 'Helps relieve fever and mild-to-moderate pain.',
  ppi_antiulcerant: 'Reduces excess stomach acid and helps soothe acidity or reflux.',
  antihypertensive: 'Helps keep blood pressure controlled when taken regularly.',
  antidiabetic: 'Helps manage blood sugar levels alongside diet and activity.',
  antibiotic: 'Treats bacterial infections; finish the full course as prescribed.',
  antihistamine: 'Relieves allergy symptoms such as sneezing, itching, or runny nose.',
  antiasthmatic_respiratory: 'Helps open airways and ease breathing symptoms.',
  nsaid_musculoskeletal: 'Reduces pain and inflammation; usually best taken after food.',
  lipid_lowering: 'Helps lower cholesterol and protect heart health.',
  antiplatelet_cardiac: 'Helps prevent blood clots as part of heart care.',
  prokinetic_antiemetic: 'Helps relieve nausea, vomiting, or bloating.',
  antifungal: 'Treats fungal infections; complete the full duration advised.',
  supplements_vitamins: 'Supports vitamin or mineral levels as advised by your doctor.',
};

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBnDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatPatternInEnglish(pattern: string): string {
  const p = pattern.trim().toUpperCase();
  switch (p) {
    case '1+0+1':
      return '1 in the morning and 1 at night';
    case '1+1+1':
      return '1 in the morning, 1 at noon, and 1 at night';
    case '0+0+1':
      return '1 at night';
    case '1+0+0':
      return '1 in the morning';
    case '0+1+0':
      return '1 at noon';
    case '1/2+0+1/2':
    case '½+0+½':
      return 'half in the morning and half at night';
    case 'OD':
      return 'once daily';
    case 'BD':
    case 'BID':
      return 'twice daily';
    case 'TDS':
    case 'TID':
      return 'three times daily';
    case 'PRN':
    case 'SOS':
      return 'as needed';
    default:
      return pattern.trim();
  }
}

export function formatMealRelationInEnglish(relation: string): string {
  switch (relation) {
    case 'AC':
      return 'before meals (empty stomach)';
    case 'PC':
      return 'after meals';
    case 'WITH_MEAL':
      return 'with food';
    case 'BEFORE_SLEEP':
      return 'before sleep';
    case 'AFTER_WAKING':
      return 'after waking up';
    case 'NONE':
      return 'any time of day';
    default:
      return 'as directed';
  }
}

/** '16:00' -> 'বিকাল ৪:০০', by the same parts of the day as the app. */
function clockInBangla(hhmm: string): string {
  const [h = 0] = hhmm.split(':').map(Number);
  const part =
    h >= 4 && h < 12 ? 'সকাল' : h >= 12 && h < 16 ? 'দুপুর' : h >= 16 && h < 20 ? 'বিকাল' : 'রাত';
  return `${part} ${toBnDigits(`${h % 12 || 12}:${hhmm.slice(3)}`)}`;
}

function clockInEnglish(hhmm: string): string {
  const [h = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * A medicine with clock times picked by a person (not related to food): how much at each time.
 * Null when it has none, and its doses follow the meals instead.
 */
export function formatPickedTimes(
  item: Pick<ConfirmItem, 'parsedPattern' | 'times'>,
): { bn: string; en: string } | null {
  if (!item.times?.length) return null;
  const amounts = item.parsedPattern.split(/[+-]/).filter((q) => q.trim() !== '0');
  const amount = (i: number) => amounts[i]?.trim() || '1';
  return {
    bn: item.times.map((c, i) => `${clockInBangla(c)} - ${toBnDigits(amount(i))}টি`).join(', '),
    en: item.times.map((c, i) => `${amount(i)} at ${clockInEnglish(c)}`).join(', '),
  };
}

/**
 * Builds bilingual per-medicine guides joined with DGDA catalog & curated drug-info.json.
 */
export function buildMedicineGuides(items: ConfirmItem[]): PrescriptionMedicineGuide[] {
  return items.map((item) => {
    const brandMatch = matchBrand(item.brandName);
    const info = getDrugInfoForBrand(item.brandName);
    const genericName = info?.generic ?? brandMatch.bestMatch?.drug.generic;
    const therapeuticClass = info?.therapeuticClass ?? brandMatch.bestMatch?.drug.therapeuticClass;

    const picked = formatPickedTimes(item);
    const patternBn = formatPatternInBangla(item.parsedPattern);
    const mealBn = formatMealRelationInBangla(item.mealRelation);
    const durationBn =
      item.durationDays > 0 ? `${toBnDigits(item.durationDays)} দিন` : 'চিকিৎসকের নির্দেশ অনুযায়ী';

    const patternEn = formatPatternInEnglish(item.parsedPattern);
    const mealEn = formatMealRelationInEnglish(item.mealRelation);
    const durationEn = item.durationDays > 0 ? `for ${item.durationDays} days` : 'as directed';

    const purposeEn = therapeuticClass ? EN_PURPOSE_BY_CLASS[therapeuticClass] : undefined;

    return {
      brandName: item.brandName,
      dosageStrength: item.dosageStrength,
      ...(genericName ? { genericName } : {}),
      ...(info?.purposeBn ? { purposeBn: info.purposeBn } : {}),
      ...(purposeEn ? { purposeEn } : {}),
      scheduleBn: picked
        ? `${picked.bn} · ${durationBn}`
        : `${patternBn} · ${mealBn} · ${durationBn}`,
      scheduleEn: picked
        ? `${picked.en} · ${durationEn}`
        : `${patternEn} · ${mealEn} · ${durationEn}`,
      ...(info?.precautionsBn ? { precautionsBn: info.precautionsBn } : {}),
      ...(info?.dietaryAdviceBn ? { dietaryAdviceBn: info.dietaryAdviceBn } : {}),
      isCritical: item.isCritical,
    };
  });
}

/**
 * Collects all numbers permitted in the AI-generated summary: numbers from confirmed items,
 * written clinical notes, and the confirmed medicine count.
 */
export function extractAllowedSummaryNumbers(
  items: ConfirmItem[],
  clinicalNotes?: PrescriptionClinicalNotes,
): Set<string> {
  const allowed = extractAllowedNumbersFromItems(items);
  allowed.add(String(items.length));
  for (const item of items) {
    for (const n of extractNumbers(formatPickedTimes(item)?.en ?? '')) allowed.add(n);
  }

  if (clinicalNotes) {
    const textParts = [
      clinicalNotes.doctorName,
      clinicalNotes.specialty,
      clinicalNotes.visitDate,
      clinicalNotes.diagnosis,
      clinicalNotes.followUp,
      ...(clinicalNotes.symptoms ?? []),
      ...(clinicalNotes.vitals ?? []),
      ...(clinicalNotes.investigations ?? []),
      ...(clinicalNotes.advice ?? []),
    ];
    for (const part of textParts) {
      if (!part) continue;
      for (const n of extractNumbers(part)) {
        allowed.add(n);
      }
    }
  }

  return allowed;
}

function hasUnauthorizedNumbers(text: string, allowed: Set<string>): string[] {
  const found = extractNumbers(text);
  return found.filter((n) => !allowed.has(n));
}

/**
 * Builds a deterministic, zero-hallucination bilingual summary from confirmed items & clinical notes.
 */
export function buildDeterministicPrescriptionSummary(
  items: ConfirmItem[],
  clinicalNotes?: PrescriptionClinicalNotes,
  now: Date = new Date(),
): PrescriptionStructuredSummary {
  const medicineGuides = buildMedicineGuides(items);
  const medNames = items.map((i) =>
    i.dosageStrength ? `${i.brandName} ${i.dosageStrength}` : i.brandName,
  );
  const symptoms = clinicalNotes?.symptoms?.filter(Boolean) ?? [];
  const diagnosis = clinicalNotes?.diagnosis?.trim();
  const advice = clinicalNotes?.advice?.filter(Boolean) ?? [];
  const investigations = clinicalNotes?.investigations?.filter(Boolean) ?? [];
  const followUp = clinicalNotes?.followUp?.trim();
  const doctorName = clinicalNotes?.doctorName?.trim();

  // ---- Bangla overview
  const bnParts: string[] = [];
  if (doctorName) {
    bnParts.push(`${doctorName}-এর প্রেসক্রিপশন অনুযায়ী`);
  }
  if (diagnosis && symptoms.length > 0) {
    bnParts.push(
      `উল্লিখিত লক্ষণ (${symptoms.join(', ')}) এবং নির্ণয় (${diagnosis})-এর জন্য মোট ${toBnDigits(items.length)}টি ওষুধ দেওয়া হয়েছে: ${medNames.join(', ')}।`,
    );
  } else if (diagnosis) {
    bnParts.push(
      `${diagnosis}-এর জন্য মোট ${toBnDigits(items.length)}টি ওষুধ দেওয়া হয়েছে: ${medNames.join(', ')}।`,
    );
  } else if (symptoms.length > 0) {
    bnParts.push(
      `${symptoms.join(', ')} লক্ষণের জন্য মোট ${toBnDigits(items.length)}টি ওষুধ দেওয়া হয়েছে: ${medNames.join(', ')}।`,
    );
  } else if (items.length > 0) {
    bnParts.push(
      `এই প্রেসক্রিপশনে মোট ${toBnDigits(items.length)}টি ওষুধ নিশ্চিত করা হয়েছে: ${medNames.join(', ')}।`,
    );
  } else {
    bnParts.push('এই প্রেসক্রিপশনে কোনো ওষুধ তালিকাভুক্ত নেই।');
  }

  if (investigations.length > 0) {
    bnParts.push(`পরীক্ষার পরামর্শ: ${investigations.join(', ')}।`);
  }
  if (advice.length > 0) {
    bnParts.push(`ডাক্তারের পরামর্শ: ${advice.join(', ')}।`);
  }
  if (followUp) {
    bnParts.push(`পরবর্তী সাক্ষাৎ (ফলো-আপ): ${followUp}।`);
  }

  // ---- English overview
  const enParts: string[] = [];
  const doctorPrefix = doctorName ? `Per ${doctorName}'s prescription, ` : '';
  const medWord = items.length === 1 ? 'medicine' : 'medicines';
  if (diagnosis && symptoms.length > 0) {
    enParts.push(
      `${doctorPrefix}${items.length} ${medWord} (${medNames.join(', ')}) were prescribed for ${diagnosis} with noted symptoms: ${symptoms.join(', ')}.`,
    );
  } else if (diagnosis) {
    enParts.push(
      `${doctorPrefix}${items.length} ${medWord} (${medNames.join(', ')}) were prescribed for ${diagnosis}.`,
    );
  } else if (symptoms.length > 0) {
    enParts.push(
      `${doctorPrefix}${items.length} ${medWord} (${medNames.join(', ')}) were prescribed for noted symptoms: ${symptoms.join(', ')}.`,
    );
  } else if (items.length > 0) {
    enParts.push(
      `${doctorPrefix}${items.length} confirmed ${medWord}: ${medNames.join(', ')}.`,
    );
  } else {
    enParts.push('No medicines are listed on this prescription.');
  }

  if (investigations.length > 0) {
    enParts.push(`Advised tests: ${investigations.join(', ')}.`);
  }
  if (advice.length > 0) {
    enParts.push(`Doctor's advice: ${advice.join(', ')}.`);
  }
  if (followUp) {
    enParts.push(`Follow-up: ${followUp}.`);
  }

  return {
    overviewBn: bnParts.join(' '),
    overviewEn: enParts.join(' '),
    medicineGuides,
    generatedAt: now.toISOString(),
    usedFallback: false,
  };
}

/**
 * Generates a bilingual prescription summary combining confirmed medicines and doctor's notes,
 * guarded by deterministic numeric verification with automatic safe fallback.
 */
export async function generatePrescriptionSummary(
  items: ConfirmItem[],
  clinicalNotes?: PrescriptionClinicalNotes,
  options: PrescriptionSummaryOptions = {},
): Promise<PrescriptionStructuredSummary> {
  const now = options.now ?? new Date();
  const deterministic = buildDeterministicPrescriptionSummary(items, clinicalNotes, now);
  const allowedNumbers = extractAllowedSummaryNumbers(items, clinicalNotes);

  const validateAndReturn = (
    candidate: { overviewBn?: unknown; overviewEn?: unknown } | null,
  ): PrescriptionStructuredSummary | null => {
    if (!candidate) return null;
    const overviewBn =
      typeof candidate.overviewBn === 'string' ? candidate.overviewBn.trim() : '';
    const overviewEn =
      typeof candidate.overviewEn === 'string' ? candidate.overviewEn.trim() : '';
    if (!overviewBn || !overviewEn) return null;

    const badBn = hasUnauthorizedNumbers(overviewBn, allowedNumbers);
    const badEn = hasUnauthorizedNumbers(overviewEn, allowedNumbers);
    if (badBn.length > 0 || badEn.length > 0) {
      return { ...deterministic, usedFallback: true };
    }

    return {
      overviewBn,
      overviewEn,
      medicineGuides: deterministic.medicineGuides,
      generatedAt: now.toISOString(),
      usedFallback: false,
    };
  };

  if (options.customResponse) {
    return validateAndReturn(options.customResponse) ?? { ...deterministic, usedFallback: true };
  }

  const apiKey = options.apiKey || process.env.OPENROUTER_API_KEY;
  if (options.useModel && apiKey && !apiKey.startsWith('mock-')) {
    try {
      const client = createOpenRouterClient(apiKey);
      const prompt = `
You are a clear, empathetic clinical communicator for a Bangladeshi family healthcare app (Uposhom).
Write a concise prescription summary in BOTH polite lay-Bangla ("overviewBn") and plain English ("overviewEn"), 2 to 4 sentences each, based strictly on the confirmed medicines and doctor's clinical notes below.

Confirmed Medicines:
${JSON.stringify(deterministic.medicineGuides, null, 2)}

Doctor's Clinical Notes:
${JSON.stringify(clinicalNotes ?? {}, null, 2)}

Strict Rules:
1. Output ONLY valid JSON: { "overviewBn": "...", "overviewEn": "..." }
2. Tie together the written symptoms/diagnosis, what the prescribed medicines address, any advised tests/advice, and the follow-up.
3. NEVER invent a diagnosis, symptom, advice, or number not present in the input above.
4. NEVER change any dosage strength, frequency, duration, vital sign, or follow-up number.
5. Never advise changing or stopping the doctor's prescription.
`.trim();

      const response = await client.chat.completions.create({
        model: AI_CONFIG.models.agentsPrimary,
        messages: [{ role: 'user', content: prompt }],
      });
      const content = response.choices[0]?.message?.content ?? '';
      const parsed = parseVisionJson(content);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const validated = validateAndReturn(parsed as Record<string, unknown>);
        if (validated) return validated;
      }
      return { ...deterministic, usedFallback: true };
    } catch {
      return { ...deterministic, usedFallback: true };
    }
  }

  return deterministic;
}
