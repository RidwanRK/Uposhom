import { MAX_JOURNAL_QUESTIONS } from './symptoms.js';

/**
 * Which summary field an answer feeds. `duration` is how the problem behaves over time (constant or
 * coming and going); `other` is anything a doctor asks that has no field of its own (where it hurts,
 * what the cough brings up, past illness).
 */
export type JournalSlot =
  'onset' | 'duration' | 'severity' | 'triggers' | 'associated' | 'currentMedicines' | 'other';

export const JOURNAL_SLOT_KEYS: readonly JournalSlot[] = [
  'onset',
  'duration',
  'severity',
  'triggers',
  'associated',
  'currentMedicines',
  'other',
];

export interface PlannedQuestion {
  question: string;
  slot: JournalSlot;
}

/** Questions a doctor asks about almost any complaint, in the order they are asked. */
const CORE: Record<
  'onset' | 'duration' | 'severity' | 'triggers' | 'associated' | 'history' | 'medicines',
  PlannedQuestion
> = {
  onset: {
    question: 'সমস্যাটি ঠিক কবে থেকে শুরু হয়েছে? হঠাৎ শুরু হয়েছে, নাকি ধীরে ধীরে?',
    slot: 'onset',
  },
  severity: {
    question:
      'কষ্টটা কতটা বেশি—হালকা, মাঝারি, নাকি খুব বেশি? এর জন্য কি দৈনন্দিন কাজ করতে অসুবিধা হচ্ছে?',
    slot: 'severity',
  },
  duration: {
    question: 'সমস্যাটি কি সারাক্ষণ থাকে, নাকি মাঝে মাঝে আসে-যায়? দিনের কোনো সময়ে কি বাড়ে?',
    slot: 'duration',
  },
  triggers: {
    question: 'কোনো কিছুতে কি বাড়ে বা কমে—যেমন খাবার, পরিশ্রম, বিশ্রাম বা আবহাওয়া?',
    slot: 'triggers',
  },
  associated: {
    question: 'এর সাথে আর কোনো সমস্যা আছে কি—যেমন জ্বর, বমি, দুর্বলতা বা ওজন কমে যাওয়া?',
    slot: 'associated',
  },
  history: {
    question: 'আগেও কখনো এমন হয়েছিল? ডায়াবেটিস, প্রেশার বা অন্য কোনো পুরনো রোগ আছে কি?',
    slot: 'other',
  },
  medicines: {
    question: 'এই সমস্যার জন্য বা অন্য কোনো কারণে এখন কোনো ওষুধ খাচ্ছেন কি? খেলে কোনটা খাচ্ছেন?',
    slot: 'currentMedicines',
  },
};

/** Asked before any journal ends, if nothing about medicines was asked yet. */
export const MEDICINES_QUESTION: PlannedQuestion = CORE.medicines;

/** Questions that depend on the kind of complaint. A complaint can match several kinds. */
const BY_KIND: { match: RegExp; questions: PlannedQuestion[] }[] = [
  {
    match: /জ্বর|fever|\bjor\b/i,
    questions: [
      { question: 'থার্মোমিটারে জ্বর মেপেছেন কি? সবচেয়ে বেশি কত উঠেছিল?', slot: 'severity' },
      {
        question: 'জ্বর কি সারাদিন থাকে, নাকি আসে-যায়? জ্বরের সাথে কাঁপুনি বা শীত লাগে কি?',
        slot: 'duration',
      },
    ],
  },
  {
    match: /কাশি|cough|kashi/i,
    questions: [
      { question: 'কাশি কি শুকনো, নাকি কফ ওঠে? কফ উঠলে তার রং কেমন?', slot: 'other' },
      {
        question: 'কাশির সাথে কখনো রক্ত এসেছে কি? রাতে বা শুয়ে থাকলে কাশি বাড়ে কি?',
        slot: 'associated',
      },
    ],
  },
  {
    match: /মাথা ?ব্যথা|মাথাব্যাথা|মাথা ?ব্যাথা|headache/i,
    questions: [
      {
        question: 'মাথার ঠিক কোন জায়গায় ব্যথা হয়—সামনে, পেছনে, এক পাশে, নাকি পুরো মাথায়?',
        slot: 'other',
      },
      {
        question: 'ব্যথার সাথে চোখে ঝাপসা দেখা, আলো সহ্য না হওয়া বা বমি ভাব হয় কি?',
        slot: 'associated',
      },
    ],
  },
  {
    match: /পেট|পাতলা পায়খানা|ডায়রিয়া|ডায়রিয়া|বমি|গ্যাস|অম্বল|বুক জ্বাল|diarrh|vomit|stomach|gastric/i,
    questions: [
      {
        question: 'পেটের ঠিক কোন জায়গায় অস্বস্তি বা ব্যথা—ওপরে, নাভির চারপাশে, নাকি নিচের দিকে?',
        slot: 'other',
      },
      {
        question: 'দিনে কতবার বমি বা পাতলা পায়খানা হচ্ছে? পায়খানায় রক্ত বা কালো রং দেখেছেন কি?',
        slot: 'severity',
      },
      { question: 'পানি ও খাবার খেতে পারছেন কি? প্রস্রাব স্বাভাবিক হচ্ছে তো?', slot: 'associated' },
    ],
  },
  {
    match: /শ্বাস|দম|হাঁপানি|হাপানি|breath|asthma/i,
    questions: [
      {
        question: 'কতটুকু কাজ করলে শ্বাস নিতে কষ্ট হয়—হাঁটলে, সিঁড়ি ভাঙলে, নাকি বসে থাকলেও?',
        slot: 'severity',
      },
      { question: 'শ্বাস নেওয়ার সময় বুকে শোঁ শোঁ শব্দ হয় কি? ধুলা বা ঠান্ডায় বাড়ে কি?', slot: 'triggers' },
    ],
  },
  {
    match: /চুলকানি|চুলকায়|র‍্যাশ|র্যাশ|ফুসকুড়ি|দানা|চামড়া|চামড়া|itch|rash|skin/i,
    questions: [
      { question: 'শরীরের কোন কোন জায়গায় হয়েছে? এটা কি ছড়িয়ে পড়ছে?', slot: 'other' },
      {
        question: 'নতুন কোনো খাবার, ওষুধ, সাবান বা প্রসাধনী ব্যবহারের পর কি শুরু হয়েছে?',
        slot: 'triggers',
      },
    ],
  },
  {
    match: /প্রস্রাব|প্রসাব|urine|urinat/i,
    questions: [
      {
        question: 'প্রস্রাবে জ্বালাপোড়া হয় কি? স্বাভাবিকের চেয়ে বেশি বার যেতে হচ্ছে কি?',
        slot: 'other',
      },
      {
        question: 'প্রস্রাবের রং বদলেছে বা কখনো রক্ত দেখেছেন কি? কোমরে বা তলপেটে ব্যথা আছে কি?',
        slot: 'associated',
      },
    ],
  },
  {
    match: /সর্দি|নাক|গলা|ঠান্ডা|ঠাণ্ডা|cold|throat/i,
    questions: [
      { question: 'গলা ব্যথা বা ঢোক গিলতে কষ্ট হয় কি?', slot: 'associated' },
      { question: 'নাক দিয়ে পানি পড়ছে, নাকি নাক বন্ধ হয়ে আছে?', slot: 'other' },
    ],
  },
  {
    match: /মাথা ঘোর|ঘুরে|দুর্বল|ক্লান্ত|dizz|weak|tired/i,
    questions: [
      { question: 'বসা থেকে দাঁড়ালে বা হঠাৎ উঠলে কি মাথা ঘোরে?', slot: 'triggers' },
      { question: 'খাওয়া-দাওয়া ও ঘুম ঠিকমতো হচ্ছে কি? ওজন কমেছে বলে মনে হয়?', slot: 'associated' },
    ],
  },
  {
    // Pain anywhere else: joints, back, chest (the red-flag guard has already seen the worst kinds).
    match: /ব্যথা|ব্যাথা|বেদনা|pain|ache/i,
    questions: [
      { question: 'ব্যথাটা ঠিক কোথায়? অন্য কোথাও কি ছড়িয়ে যায়?', slot: 'other' },
      { question: 'ব্যথাটা কেমন—চিনচিনে, কামড়ানো, জ্বালাপোড়া, নাকি চাপ ধরা?', slot: 'other' },
      { question: 'নড়াচড়া, হাঁটা বা কাজ করলে কি ব্যথা বাড়ে?', slot: 'triggers' },
    ],
  },
];

/** The complaint already says when it started ("৩ দিন ধরে", "since yesterday"). */
const SAYS_WHEN =
  /দিন|সপ্তাহ|মাস|বছর|ঘণ্টা|ঘন্টা|গতকাল|কাল থেকে|আজ|সকাল থেকে|রাত থেকে|ধরে|day|week|month|hour|yesterday|since/i;

/**
 * The questions to ask, in order, when the AI cannot choose them: still shaped by the complaint
 * (a cough gets asked about phlegm, a stomach ache about where and how often), never more than
 * MAX_JOURNAL_QUESTIONS, and always ending on current medicines, which every doctor asks.
 */
export function fallbackJournalQuestions(complaint: string): PlannedQuestion[] {
  const specific: PlannedQuestion[] = [];
  for (const kind of BY_KIND) {
    if (!kind.match.test(complaint)) continue;
    for (const q of kind.questions) {
      if (!specific.some((s) => s.question === q.question)) specific.push(q);
    }
  }

  // A kind-specific question about severity, pattern, triggers or associated symptoms replaces the
  // generic one for that field.
  const covered = (slot: JournalSlot) => specific.some((s) => s.slot === slot);
  const head = SAYS_WHEN.test(complaint) ? [] : [CORE.onset];
  const tail = [
    ...(['severity', 'duration', 'triggers', 'associated'] as const)
      .filter((k) => !covered(k))
      .map((k) => CORE[k]),
    CORE.history,
    CORE.medicines,
  ];

  // Keep the newest kind-specific questions out before dropping any core one; past history goes
  // before medicines if it still does not fit.
  const room = MAX_JOURNAL_QUESTIONS - head.length - tail.length;
  const picked = specific.slice(0, Math.max(room, 0));
  const all = [...head, ...picked, ...tail];
  while (all.length > MAX_JOURNAL_QUESTIONS) all.splice(all.length - 2, 1);
  return all;
}
