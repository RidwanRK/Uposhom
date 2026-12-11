import { z } from 'zod';

/**
 * Which doctor to see after a symptom journal: the outpatient departments a person finds at a
 * Bangladeshi hospital or chamber. MEDICINE (মেডিসিন বিশেষজ্ঞ) is the general physician and the
 * safe first stop when the problem does not clearly belong to one organ.
 *
 * This is triage, not a diagnosis: it names a kind of doctor, never a disease.
 */
export const DOCTOR_DEPARTMENTS = [
  'MEDICINE',
  'PAEDIATRICS',
  'GYNAECOLOGY',
  'CARDIOLOGY',
  'CHEST',
  'GASTROENTEROLOGY',
  'NEUROLOGY',
  'ENT',
  'EYE',
  'DERMATOLOGY',
  'ORTHOPAEDICS',
  'RHEUMATOLOGY',
  'NEPHROLOGY',
  'UROLOGY',
  'ENDOCRINOLOGY',
  'PSYCHIATRY',
  'DENTAL',
  'SURGERY',
] as const;
export const doctorDepartment = z.enum(DOCTOR_DEPARTMENTS);
export type DoctorDepartment = z.infer<typeof doctorDepartment>;

/**
 * How soon to see that doctor. Emergencies never get here: the red-flag guard sends them to 999
 * before any of this runs.
 *  - WATCH: nothing said needs a doctor yet; see this department if it does not improve or gets worse.
 *  - ROUTINE: see a doctor in the next few days.
 *  - SOON: see a doctor today or tomorrow.
 */
export const CARE_URGENCIES = ['WATCH', 'ROUTINE', 'SOON'] as const;
export const careUrgency = z.enum(CARE_URGENCIES);
export type CareUrgency = z.infer<typeof careUrgency>;

/** How many days of earlier journal entries are looked at alongside the new one. */
export const CARE_HISTORY_DAYS = 14;
/** Symptoms written down on this many separate days in the window always mean: see a doctor. */
export const CARE_REPEAT_DAYS = 3;
/** Under this age the first doctor is the child specialist. */
export const PAEDIATRIC_AGE_LIMIT = 13;

export const careAdvice = z.object({
  urgency: careUrgency,
  department: doctorDepartment,
  /** A second department that would also fit, when the first is not the only sensible one. */
  alsoDepartment: doctorDepartment.optional(),
  /** Why this department, one or two short sentences. Never names a disease. */
  reasonBn: z.string().optional(),
  reasonEn: z.string().optional(),
  /** Separate days with symptoms written down in the last `windowDays` days, today included. */
  symptomDays: z.number().int().min(1),
  windowDays: z.number().int(),
  /** AI: the model chose it (within the safety floors). RULES: the keyword rules, no model. */
  source: z.enum(['AI', 'RULES']),
});
export type CareAdvice = z.infer<typeof careAdvice>;

const ORDER: Record<CareUrgency, number> = { WATCH: 0, ROUTINE: 1, SOON: 2 };

/** The more urgent of two levels. */
export function moreUrgent(a: CareUrgency, b: CareUrgency): CareUrgency {
  return ORDER[a] >= ORDER[b] ? a : b;
}

/**
 * Words that point to a department, Bangla and English. Earlier departments win a tie. Headache,
 * fever and weakness are not listed: they go to MEDICINE, the default.
 *
 * A word matches only where a word starts, so "কান" (ear) is not found inside "চুলকানি" (itching),
 * nor "ear" inside "heart". Bangla words may take endings ("কাশিতে", "পেটে"); an English word must
 * be whole (a plural is fine) unless it ends in `*`, a stem ("menstru*").
 */
const DEPARTMENT_WORDS: Array<[DoctorDepartment, string[]]> = [
  [
    'GYNAECOLOGY',
    [
      'মাসিক',
      'পিরিয়ড',
      'গর্ভ',
      'প্রেগন্যান্ট',
      'অন্তঃসত্ত্বা',
      'স্রাব',
      'স্তন',
      'period',
      'menstru*',
      'pregnan*',
      'vaginal',
      'breast',
    ],
  ],
  [
    'CARDIOLOGY',
    [
      'বুক ধড়ফড়',
      'বুকে চাপ',
      'হার্ট',
      'হৃদ',
      'রক্তচাপ',
      'প্রেশার',
      'palpitat*',
      'heart',
      'blood pressure',
    ],
  ],
  [
    'CHEST',
    [
      'কাশি',
      'কফ',
      'শ্বাস',
      'হাঁপানি',
      'হাঁপ',
      'cough',
      'phlegm',
      'sputum',
      'breath',
      'asthma',
      'wheez*',
    ],
  ],
  [
    'GASTROENTEROLOGY',
    [
      'পেট',
      'বমি',
      'পায়খানা',
      'ডায়রিয়া',
      'ডাইরিয়া',
      'গ্যাস',
      'অম্বল',
      'বুক জ্বালা',
      'জন্ডিস',
      'কোষ্ঠ',
      'লিভার',
      'stomach',
      'abdom*',
      'vomit*',
      'diarrh*',
      'acidity',
      'gastric',
      'jaundice',
      'constipat*',
      'liver',
    ],
  ],
  [
    'NEUROLOGY',
    [
      'মাথা ঘোরা',
      'মাথা ঘুরা',
      'অবশ',
      'খিঁচুনি',
      'মাইগ্রেন',
      'ঝিঁঝিঁ',
      'কাঁপুনি',
      'dizz*',
      'numb',
      'seizure',
      'fits',
      'migraine',
      'tingling',
      'tremor',
    ],
  ],
  [
    'ENT',
    [
      'কান',
      'নাক',
      'গলা ব্যথা',
      'গলাব্যথা',
      'গলায় ব্যথা',
      'টনসিল',
      'সাইনাস',
      'ear',
      'nose',
      'throat',
      'tonsil*',
      'sinus*',
    ],
  ],
  ['EYE', ['চোখ', 'দৃষ্টি', 'ঝাপসা', 'eye', 'vision', 'blurred']],
  [
    'DERMATOLOGY',
    [
      'চুলকানি',
      'চুলকায়',
      'চামড়া',
      'ত্বক',
      'ফুসকুড়ি',
      'র‍্যাশ',
      'দাদ',
      'ব্রণ',
      'চুল পড়া',
      'itch',
      'skin',
      'rash',
      'acne',
      'eczema',
      'hair fall',
    ],
  ],
  ['RHEUMATOLOGY', ['গিঁট', 'গিরা', 'জয়েন্ট', 'বাতের', 'বাত ব্যথা', 'বাতব্যথা', 'joint', 'arthrit*']],
  [
    'ORTHOPAEDICS',
    [
      'হাড়',
      'ভেঙে',
      'মচকে',
      'কোমর',
      'পিঠে ব্যথা',
      'পিঠ ব্যথা',
      'ঘাড়',
      'হাঁটু',
      'bone',
      'fracture',
      'sprain',
      'back pain',
      'neck pain',
      'knee',
    ],
  ],
  ['NEPHROLOGY', ['কিডনি', 'kidney']],
  ['UROLOGY', ['প্রস্রাব', 'পাথর', 'urine', 'urinat*', 'stone', 'prostate']],
  ['ENDOCRINOLOGY', ['ডায়াবেটিস', 'সুগার', 'থাইরয়েড', 'diabet*', 'sugar', 'thyroid']],
  [
    'PSYCHIATRY',
    [
      'ঘুম হয় না',
      'ঘুম আসে না',
      'দুশ্চিন্তা',
      'মন খারাপ',
      'ডিপ্রেশন',
      'হতাশ',
      'anxiety',
      'depress*',
      'insomnia',
      'panic',
    ],
  ],
  ['DENTAL', ['দাঁত', 'মাড়ি', 'tooth', 'teeth', 'gum']],
];

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function wordPattern(word: string): RegExp {
  if (/[\u0980-\u09FF]/.test(word)) return new RegExp(`(?:^|[^\u0980-\u09FF])${escape(word)}`);
  if (word.endsWith('*')) return new RegExp(`\\b${escape(word.slice(0, -1))}`, 'i');
  return new RegExp(`\\b${escape(word)}(?:s|es)?\\b`, 'i');
}

const DEPARTMENT_PATTERNS: Array<[DoctorDepartment, RegExp[]]> = DEPARTMENT_WORDS.map(
  ([dept, words]) => [dept, words.map(wordPattern)],
);

/**
 * The department the words point to most, or MEDICINE when none do. The keyword fallback when the
 * model cannot be asked; also what the tests pin.
 */
export function departmentFromText(text: string): DoctorDepartment {
  let best: DoctorDepartment = 'MEDICINE';
  let bestScore = 0;
  for (const [dept, patterns] of DEPARTMENT_PATTERNS) {
    const score = patterns.reduce((n, p) => (p.test(text) ? n + 1 : n), 0);
    if (score > bestScore) {
      best = dept;
      bestScore = score;
    }
  }
  return best;
}
