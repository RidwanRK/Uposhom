/**
 * In-app MOCK of the Uposhom API (Master Plan section 16.3), so workstream D can build and demo every
 * screen before A, B and C ship the live endpoints. It returns exactly the shapes in
 * packages/shared and is switched off by setting EXPO_PUBLIC_API_URL (see src/api/config.ts).
 *
 * Demo accounts (sign-in takes any email and any password, with no code step; the emailed code for
 * sign-up, reset and step-up is always 123456; data resets on reload):
 *   sign in with any email     Family account, Free tier, one profile
 *   an email starting "empty"  the same with no medicines yet (empty@x.com): the first-run Home
 *   an email starting "ended"  a past prescription but no medicines now: Home between courses
 *   sign up with any email     new Family or Pharmacy account, Free tier, one profile
 *   demo@uposhom.app           demo admin: Premium, 3 profiles, alerts, agent traces
 * Premium asks for a mobile number; Applink's SMS code is always 12345. Number endings:
 *   1111 "number not accepted" (E1317), 9999 "number blocked" (E1342),
 *   0000 "not on the test list" (E1343), 5555 "service trouble" (E1603)
 * "I'm a family member": a code the admin made on this page works as on the server; any other six
 * digits sign in as the demo family's first member (the live server accepts only real codes).
 * A new Pharmacy account starts with four sample orders (new, new with a prescription, being
 * prepared, delivered). The customer's code for every sample order is 1234.
 * There are no demo pharmacies: search and ordering list only the Pharmacy accounts signed up in
 * this session (same browser tab, no reload), whose store pin starts in Dhanmondi. The mock always
 * places the customer in Dhanmondi too, so those stores are in reach. An order goes to that
 * account's Orders tab. Each family account has one sample prescription to attach.
 *
 * IMPORTANT: the dose generation below stands in for packages/schedule-engine, which runs on the
 * server only. The real app never computes doses.
 */
import type {
  TimelineEntry,
  AlertItem,
  CareAdvice,
  ConfirmItem,
  Dose,
  DoctorSummary,
  MedicineAtTime,
  OrderStatus,
  PharmacyOrder,
  PrescriptionClinicalNotes,
  PrescriptionStructuredSummary,
  PrescriptionSummary,
  Profile,
  StockMatch,
  StockStatus,
  StoreProfile,
} from '@uposhom/shared';
import {
  quickDoseBody,
  CARE_HISTORY_DAYS,
  departmentFromText,
  doseOpensAt,
  fallbackJournalQuestions,
  type PlannedQuestion,
} from '@uposhom/shared';
import { dhakaDateKey, dhakaParts } from '../../utils/dates';
import { checkRedFlag, EMERGENCY_MESSAGE } from '../../utils/redflag';
import { toBn, toLatinDigits } from '../../utils/bangla';
import { answerScheduleQuestion } from '../../utils/scheduleAnswer';
import type { UploadFile } from '../client';
import { BN_ALIASES, DRUGS, PATTERNS, REPORTS, TIMELINE, TRACES } from './seed';

interface MockReq {
  method: string;
  path: string;
  query: Record<string, string | number | boolean | undefined>;
  body: unknown;
  upload?: { field: string; file: UploadFile; fields?: Record<string, string> };
  token: string | null;
}
interface MockRes {
  status: number;
  json: unknown;
}

const DEMO_ADMIN = 'demo@uposhom.app';
const DEMO_PHONE = '01700000099';
const OTP = '12345'; // Applink's SMS codes (Premium, Family Link) are 5 digits
const EMAIL_OTP = '123456'; // our emailed codes are 6
const DEMO_PASSWORD = 'demo1234';
const FREE_SCAN_LIMIT = 5;
// The server's default allowances and pay-per-use prices (apps/api/src/billing/config.ts).
const PLAN_ALLOWANCES = {
  free: { scans: FREE_SCAN_LIMIT, sms: 30 },
  premium: { scans: 100, sms: 500 },
};
const CAAS_PRICES = { SCAN: '5.00', DOCTOR_SUMMARY: '2.00', REPORT_EXPLAIN: '5.00' } as const;
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ok = (json: unknown, status = 200): MockRes => ({ status, json });
const fail = (status: number, code: string, message?: string): MockRes => ({
  status,
  json: { success: false, error: { code, message } },
});

interface World {
  userId: string;
  email: string;
  /** Local form. Null until a number is verified while subscribing to Premium. */
  msisdn: string | null;
  role: 'FAMILY_ADMIN' | 'PHARMACY_OWNER';
  isAdmin: boolean;
  circleId: string;
  tier: 'FREE' | 'PREMIUM';
  profiles: Profile[];
  /** `held`: unanswered when its prescription was switched off, so in no list or count. */
  doses: (Dose & { profileId: string; prescriptionId?: string; held?: boolean })[];
  alerts: AlertItem[];
  sub: { status: 'INACTIVE' | 'PENDING' | 'ACTIVE' | 'CANCELLED'; pendingSince?: number };
  scans: number;
  scanCredits: number;
  summaryCredits: number;
  settings: { discreetSms: boolean; smsReminders: boolean };
  charges: Map<string, { purpose: string; status: string; verifiedAt?: number; attempts: number }>;
  journals: Map<
    string,
    { profileId: string; first: string; questions: PlannedQuestion[]; answers: (string | null)[] }
  >;
  summaries: Map<string, DoctorSummary>;
  pharmacyProfile: StoreProfile;
  stock: Map<string, { status: StockStatus; updatedAt: string }>;
  stepUp: boolean;
  /** The number a Premium subscription code was sent to and not yet used. */
  subOtpTo: string | null;
  /** A Pharmacy account's incoming orders, with the customer's code the server keeps. */
  orders: MockOrder[];
  /** A family account's own orders. The same object as in the store's list, for a mock store. */
  myOrders: {
    order: MockOrder;
    pharmacy: { id: string; name: string; address: string; phone: string };
  }[];
  /** A Pharmacy account's daily counts for its dashboard, by `day|drugId` ('' = the store). */
  stats: Map<string, { shown: number; missed: number }>;
  /** Confirmed prescriptions, newest first: the Vault list, and attaching to an order. */
  prescriptions: (PrescriptionSummary & { profileName: string; scanned?: boolean })[];
}

type MockOrder = PharmacyOrder & {
  handoverCode: string;
  codeAttempts: number;
  /** Who ordered (the customer's account), for counting returning customers. */
  customerKey: string | null;
};

const worlds = new Map<string, World>(); // by email
const worldsById = new Map<string, World>(); // by user id: tokens carry it
let idSeq = 100;
const nid = (p: string) => `${p}_${idSeq++}`;

const MEAL_TIMES = { morning: '08:00', noon: '13:30', evening: '17:00', night: '20:30' };

function isoDhaka(dateKey: string, hhmm: string): string {
  return `${dateKey}T${hhmm}:00+06:00`;
}

function hhmmShift(hhmm: string, deltaMin: number): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const total = (((h * 60 + m + deltaMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function relationText(rel: MealRel): string {
  return rel === 'AC'
    ? 'খাবার ৩০ মিনিট পূর্বে'
    : rel === 'PC'
      ? 'খাবার পর'
      : rel === 'WITH_MEAL'
        ? 'খাবারের সাথে'
        : rel === 'BEFORE_SLEEP'
          ? 'ঘুমানোর আগে'
          : rel === 'AFTER_WAKING'
            ? 'ঘুম থেকে উঠে'
            : '';
}
type MealRel = ConfirmItem['mealRelation'];

function drugByName(name: string) {
  const n = name.toLowerCase().trim();
  return (
    DRUGS.find((d) => d.nameEn.toLowerCase() === n) ??
    DRUGS.find((d) => d.nameEn.toLowerCase().startsWith(n)) ??
    DRUGS.find((d) => n.startsWith(d.nameEn.toLowerCase()))
  );
}

function makeDose(
  profileId: string,
  dateKey: string,
  hhmm: string,
  medicine: string,
  meal: MealRel,
  critical: boolean,
  now: number,
): Dose & { profileId: string } {
  const drug = drugByName(medicine);
  const dueAt = isoDhaka(dateKey, hhmm);
  const past = new Date(dueAt).getTime() < now - 45 * MIN;
  return {
    id: nid('dose'),
    profileId,
    dueAt,
    medicine: drug
      ? /\d/.test(drug.nameEn)
        ? drug.nameEn
        : `${drug.nameEn} ${drug.strength}`
      : medicine,
    medicineBn: drug?.nameBn,
    strength: drug?.strength,
    form: drug?.form ?? 'Tablet',
    instructions: relationText(meal),
    mealRelation: meal,
    status: past ? 'TAKEN' : 'SCHEDULED',
    takenAt: past ? new Date(new Date(dueAt).getTime() - 5 * MIN).toISOString() : null,
    isCritical: critical,
  };
}

type SeedDose = [hhmm: string, name: string, meal: MealRel, critical?: boolean];
const SEED_PLANS: Record<'self' | 'father' | 'mother', SeedDose[]> = {
  father: [
    ['07:30', 'Seclo 20', 'AC'],
    ['08:00', 'Metformin 500', 'PC', true],
    ['13:30', 'Metformin 500', 'PC', true],
    ['13:30', 'Amlodipine 5', 'PC'],
    ['20:30', 'Metformin 500', 'PC', true],
    ['20:30', 'Atorvastatin 10', 'PC'],
  ],
  mother: [
    ['08:30', 'Napa Extra', 'PC'],
    ['20:30', 'Napa Extra', 'PC'],
  ],
  self: [
    ['07:30', 'Seclo 20', 'AC'],
    ['08:30', 'Napa Extra', 'PC', true],
    ['13:30', 'Amlodipine 5', 'PC'],
    ['20:30', 'Napa Extra', 'PC', true],
  ],
};

/**
 * A week either side of today, like a course confirmed a week ago, so the Schedule tab has days to
 * show. Past days get a fixed mix of answers: mostly taken, some late, skipped or missed.
 */
function seedDoses(profileId: string, who: 'self' | 'father' | 'mother', now: number) {
  const out: (Dose & { profileId: string })[] = [];
  for (let off = -6; off <= 6; off++) {
    const day = dhakaDateKey(now + off * DAY);
    SEED_PLANS[who].forEach(([hhmm, name, meal, crit = false], i) => {
      const dose = makeDose(profileId, day, hhmm, name, meal, crit, now);
      if (off < 0) {
        const k = (i + off * 3 + 60) % 9;
        if (k === 0) {
          dose.status = 'MISSED';
          dose.takenAt = null;
        } else if (k === 4) {
          dose.status = 'SKIPPED';
          dose.takenAt = null;
        } else if (k === 2) {
          dose.status = 'TAKEN_LATE';
          dose.takenAt = new Date(new Date(dose.dueAt).getTime() + 50 * MIN).toISOString();
        }
      }
      out.push(dose);
    });
  }
  return out;
}

/** A confirmed prescription from a few days ago, owning the profile's doses of its medicines. */
function seedPrescription(
  w: World,
  profileId: string,
  daysAgo: number,
  medicines: [brand: string, strength: string, pattern: string, days: number, meal: MealRel][],
  now: number,
) {
  const id = nid('pre_confirmed');
  const confirmed = now - daysAgo * DAY;
  w.prescriptions.push({
    id,
    profileId,
    profileName: w.profiles.find((p) => p.id === profileId)?.name ?? 'আমি',
    confirmedAt: new Date(confirmed).toISOString(),
    active: true,
    scanned: true,
    items: medicines.map(([brandName, strength, pattern, durationDays, mealRelation]) => ({
      brandName,
      strength,
      form: 'Tablet',
      pattern,
      mealRelation,
      durationDays,
      asNeeded: false,
      isCritical: w.doses.some(
        (d) => d.profileId === profileId && d.medicine.startsWith(brandName) && d.isCritical,
      ),
      courseEndsOn: dhakaDateKey(confirmed + (durationDays - 1) * DAY),
    })),
  });
  for (const d of w.doses) {
    if (d.profileId === profileId && medicines.some(([brand]) => d.medicine.startsWith(brand))) {
      d.prescriptionId = id;
    }
  }
}

/** The medicines the profile takes now: not those of a switched-off prescription. */
function currentMedicines(w: World, profileId: string): string[] {
  const off = new Set(w.prescriptions.filter((p) => !p.active).map((p) => p.id));
  return [
    ...new Set(
      w.doses
        .filter((d) => d.profileId === profileId && !off.has(d.prescriptionId ?? ''))
        .map((d) => d.medicine),
    ),
  ];
}

/** Like the API: the switched-on prescriptions' medicines at `at`, each with its latest dose. */
function medicinesAt(w: World, profileId: string, at: number): MedicineAtTime[] {
  const day = dhakaDateKey(at);
  return w.prescriptions
    .filter((p) => p.profileId === profileId && p.active && Date.parse(p.confirmedAt) <= at)
    .flatMap((p) =>
      p.items
        .filter((i) => i.asNeeded || (i.courseEndsOn ?? '') >= day)
        .map((i) => {
          const last = w.doses
            .filter(
              (d) =>
                !d.held &&
                d.prescriptionId === p.id &&
                d.medicine.startsWith(i.brandName) &&
                new Date(d.dueAt).getTime() <= at,
            )
            .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
            .at(-1);
          return {
            name: [i.brandName, i.strength].filter(Boolean).join(' '),
            pattern: i.pattern,
            mealRelation: i.mealRelation,
            asNeeded: i.asNeeded,
            since: dhakaDateKey(p.confirmedAt),
            ...(last
              ? {
                  lastDose: {
                    dueAt: last.dueAt,
                    status: last.status,
                    ...(last.takenAt ? { takenAt: last.takenAt } : {}),
                  },
                }
              : {}),
          };
        }),
    );
}

function adherence(w: World, profileId: string, now: number): number | null {
  const due = w.doses.filter(
    (d) => !d.held && d.profileId === profileId && new Date(d.dueAt).getTime() <= now,
  );
  if (due.length === 0) return null;
  const taken = due.filter((d) => d.status === 'TAKEN' || d.status === 'TAKEN_LATE').length;
  return Math.round((taken / due.length) * 1000) / 10;
}

// ---- medicine orders (domain/orders.ts on the server): fixed catalogue prices, a delivery charge
// of ৳30 + ৳10 per started km that the pharmacy keeps, cash on delivery.
const SAMPLE_CODE = '1234';
const OPEN_ORDER: OrderStatus[] = [
  'REQUESTED',
  'AWAITING_CUSTOMER',
  'ACCEPTED',
  'OUT_FOR_DELIVERY',
  'READY_FOR_PICKUP',
];
const money = (n: number) => Math.round(n * 100) / 100;

function orderLines(items: { drugId: string; qty: number }[]) {
  return items.flatMap(({ drugId, qty }) => {
    const d = DRUGS.find((x) => x.id === drugId);
    return d
      ? [
          {
            drugId: d.id,
            nameEn: d.nameEn,
            nameBn: d.nameBn,
            strength: d.strength,
            form: d.form,
            unitPrice: d.indicativePrice,
            qty,
            lineTotal: money(d.indicativePrice * qty),
            available: null as boolean | null,
          },
        ]
      : [];
  });
}

function sampleOrder(
  now: number,
  o: {
    code: string;
    status: OrderStatus;
    fulfilment: 'DELIVERY' | 'PICKUP';
    minutesAgo: number;
    items: { drugId: string; qty: number }[];
    contactName: string;
    distanceKm: number | null;
    address: string | null;
    note?: string;
    prescription?: PharmacyOrder['prescription'];
    customerKey?: string;
    /** Missing at the store (answered "Don't have"). */
    lacking?: string[];
  },
): MockOrder {
  const items = orderLines(o.items);
  const created = now - o.minutesAgo * MIN;
  const done = !OPEN_ORDER.includes(o.status);
  if (o.status !== 'REQUESTED') {
    for (const i of items) i.available = !(o.lacking ?? []).includes(i.drugId);
  }
  const itemsTotal = money(
    items.filter((i) => i.available !== false).reduce((sum, i) => sum + i.lineTotal, 0),
  );
  const deliveryFee =
    o.fulfilment === 'DELIVERY' && o.distanceKm !== null
      ? 30 + 10 * Math.max(1, Math.ceil(o.distanceKm))
      : 0;
  const at = (min: number) => new Date(created + min * MIN).toISOString();
  return {
    id: nid('ord'),
    code: o.code,
    status: o.status,
    fulfilment: o.fulfilment,
    items,
    itemsTotal,
    deliveryFee,
    total: money(itemsTotal + deliveryFee),
    distanceKm: o.distanceKm,
    address: o.address,
    note: o.note ?? null,
    closeReason: null,
    createdAt: at(0),
    expiresAt: o.status === 'REQUESTED' ? at(30) : null,
    respondedAt: o.status === 'REQUESTED' || o.status === 'EXPIRED' ? null : at(5),
    dispatchedAt: o.status === 'DELIVERED' ? at(20) : null,
    closedAt: done ? at(45) : null,
    contactName: o.contactName,
    contactPhone: '01712345678',
    lat: o.fulfilment === 'DELIVERY' ? 23.7509 : null,
    lng: o.fulfilment === 'DELIVERY' ? 90.3755 : null,
    prescription: o.prescription ?? null,
    handoverCode: SAMPLE_CODE,
    codeAttempts: 0,
    customerKey: o.customerKey ?? null,
  };
}

function sampleOrders(now: number): MockOrder[] {
  return [
    sampleOrder(now, {
      code: 'K7Q2M9',
      status: 'REQUESTED',
      fulfilment: 'DELIVERY',
      minutesAgo: 4,
      items: [
        { drugId: 'd_napa500', qty: 20 },
        { drugId: 'd_seclo20', qty: 14 },
      ],
      contactName: 'রহিম উদ্দিন',
      distanceKm: 1.4,
      address: 'বাড়ি ৩, রোড ৭, ধানমন্ডি, ঢাকা',
    }),
    sampleOrder(now, {
      code: 'H3W8PA',
      status: 'REQUESTED',
      fulfilment: 'PICKUP',
      minutesAgo: 22,
      items: [
        { drugId: 'd_metformin500', qty: 60 },
        { drugId: 'd_amlodipine5', qty: 30 },
      ],
      contactName: 'সালেহা বেগম',
      distanceKm: null,
      address: null,
      note: 'আসরের পরে আসব',
      prescription: [
        { brandName: 'Metformin', strength: '500mg', pattern: '1+0+1', durationDays: 30 },
        { brandName: 'Amlodipine', strength: '5mg', pattern: '1+0+0', durationDays: 30 },
      ],
    }),
    sampleOrder(now, {
      code: 'B9TR4X',
      status: 'ACCEPTED',
      fulfilment: 'DELIVERY',
      minutesAgo: 40,
      items: [{ drugId: 'd_omep20', qty: 28 }],
      contactName: 'করিম মিয়া',
      distanceKm: 2.6,
      address: 'ফ্ল্যাট ৫বি, সাতমসজিদ রোড, ধানমন্ডি',
    }),
    sampleOrder(now, {
      code: 'M2NC7E',
      status: 'DELIVERED',
      fulfilment: 'DELIVERY',
      minutesAgo: 26 * 60,
      items: [{ drugId: 'd_ace500', qty: 10 }],
      contactName: 'নাসরিন আক্তার',
      distanceKm: 0.8,
      address: 'রোড ২, ধানমন্ডি',
      customerKey: 'sample-nasrin',
    }),
    // A few days of history, so the dashboard has something to show.
    sampleOrder(now, {
      code: 'Q4ZK8T',
      status: 'DELIVERED',
      fulfilment: 'DELIVERY',
      minutesAgo: 3 * 24 * 60,
      items: [
        { drugId: 'd_napa500', qty: 20 },
        { drugId: 'd_metformin500', qty: 30 },
      ],
      contactName: 'নাসরিন আক্তার',
      distanceKm: 0.8,
      address: 'রোড ২, ধানমন্ডি',
      customerKey: 'sample-nasrin',
      lacking: ['d_metformin500'],
    }),
    sampleOrder(now, {
      code: 'R7DW2C',
      status: 'COLLECTED',
      fulfilment: 'PICKUP',
      minutesAgo: 4 * 24 * 60,
      items: [{ drugId: 'd_seclo20', qty: 28 }],
      contactName: 'জামাল হোসেন',
      distanceKm: null,
      address: null,
      customerKey: 'sample-jamal',
    }),
    sampleOrder(now, {
      code: 'T5HN9V',
      status: 'EXPIRED',
      fulfilment: 'DELIVERY',
      minutesAgo: 5 * 24 * 60,
      items: [{ drugId: 'd_amlodipine5', qty: 30 }],
      contactName: 'রুবিনা ইয়াসমিন',
      distanceKm: 1.9,
      address: 'ধানমন্ডি ৯/এ',
    }),
  ];
}

/** A week of being shown to customers, with a medicine the store keeps missing. */
function sampleStats(now: number): World['stats'] {
  const stats: World['stats'] = new Map();
  [14, 9, 17, 12, 8, 15, 6].forEach((shown, i) => {
    const day = dhakaDateKey(now - (6 - i) * 24 * 60 * MIN);
    stats.set(`${day}|`, { shown, missed: 0 });
    stats.set(`${day}|d_metformin500`, { shown: 3, missed: 2 });
    if (i % 2 === 0) stats.set(`${day}|d_amlodipine5`, { shown: 2, missed: 1 });
  });
  return stats;
}

/** Ends what nobody answered in time, as the server's sweep does. */
function sweepOrders(w: World) {
  const now = Date.now();
  for (const o of w.orders) {
    if (
      (o.status === 'REQUESTED' || o.status === 'AWAITING_CUSTOMER') &&
      o.expiresAt &&
      new Date(o.expiresAt).getTime() <= now
    ) {
      o.closeReason = o.status === 'REQUESTED' ? 'NO_RESPONSE' : 'NO_APPROVAL';
      o.status = 'EXPIRED';
      o.closedAt = new Date(now).toISOString();
      o.expiresAt = null;
    } else if (
      (o.status === 'OUT_FOR_DELIVERY' || o.status === 'READY_FOR_PICKUP') &&
      o.expiresAt &&
      new Date(o.expiresAt).getTime() <= now
    ) {
      // Sent out and never completed: closed after 48 hours, nobody blamed.
      o.closeReason = 'NOT_COMPLETED';
      o.status = 'EXPIRED';
      o.closedAt = new Date(now).toISOString();
      o.expiresAt = null;
    }
  }
}

const orderView = ({
  handoverCode: _c,
  codeAttempts: _a,
  customerKey: _k,
  ...o
}: MockOrder): PharmacyOrder => o;

function ensureWorld(email: string, accountType?: 'INDIVIDUAL' | 'PHARMACY'): World {
  const existing = worlds.get(email);
  if (existing) return existing;
  const now = Date.now();
  const isDemo = email === DEMO_ADMIN;
  const userId = nid('usr');
  const selfId = nid('prf');
  const w: World = {
    userId,
    email,
    msisdn: isDemo ? DEMO_PHONE : null,
    role: accountType === 'PHARMACY' ? 'PHARMACY_OWNER' : 'FAMILY_ADMIN',
    isAdmin: isDemo,
    circleId: nid('cir'),
    tier: isDemo ? 'PREMIUM' : 'FREE',
    profiles: [],
    doses: [],
    alerts: [],
    sub: { status: isDemo ? 'ACTIVE' : 'INACTIVE' },
    scans: 3,
    scanCredits: 0,
    summaryCredits: 0,
    settings: { discreetSms: false, smsReminders: true },
    charges: new Map(),
    journals: new Map(),
    summaries: new Map(),
    pharmacyProfile: {
      name: 'আপনার ফার্মেসি',
      address: 'ধানমন্ডি ১৫, ঢাকা',
      phone: isDemo ? DEMO_PHONE : '',
      openingHours: 'সকাল ০৯:০০ থেকে রাত ১০:০০',
      lat: 23.7461,
      lng: 90.3742,
      isPartner: false,
      priorityListing: false,
    },
    stock: new Map(
      DRUGS.slice(0, 10).map((d, i) => [
        d.id,
        {
          status: (i % 4 === 3 ? 'OUT_OF_STOCK' : 'IN_STOCK') as StockStatus,
          updatedAt: new Date(now - (i + 1) * 40 * MIN).toISOString(),
        },
      ]),
    ),
    stepUp: false,
    subOtpTo: null,
    orders: accountType === 'PHARMACY' ? sampleOrders(now) : [],
    myOrders: [],
    stats: accountType === 'PHARMACY' ? sampleStats(now) : new Map(),
    prescriptions: [],
  };

  w.profiles.push({
    id: selfId,
    // The name typed at sign-up, like the real server's self profile.
    name: isDemo ? 'আমি (সালমা)' : (accounts.get(email)?.name ?? 'আমি'),
    relationship: 'SELF',
    age: 34,
    avatar: '🙂',
    status: 'OK',
    allergies: '',
    mealTimes: { ...MEAL_TIMES },
    quietHours: { start: '22:00', end: '06:00' },
    phoneLinked: true,
    myRole: 'ADMIN',
    links: [{ id: nid('lnk'), userId, name: 'আমি', role: 'ADMIN' }],
  });
  const start = email.toLowerCase();
  if (w.role === 'FAMILY_ADMIN' && !start.startsWith('empty')) {
    if (!start.startsWith('ended')) w.doses.push(...seedDoses(selfId, 'self', now));
    // Two confirmed prescriptions: to switch off, or to attach to an order without scanning first.
    seedPrescription(
      w,
      selfId,
      3,
      [
        ['Seclo', '20mg', '1+0+0', 14, 'AC'],
        ['Napa', '500mg', '1+0+1', 14, 'PC'],
      ],
      now,
    );
    seedPrescription(w, selfId, 10, [['Amlodipine', '5mg', '0+1+0', 30, 'PC']], now);
  }

  if (isDemo) {
    const fatherId = nid('prf');
    const motherId = nid('prf');
    w.profiles.push(
      {
        id: fatherId,
        name: 'বাবা (আবুল কালাম)',
        relationship: 'FATHER',
        age: 68,
        avatar: '👴',
        status: 'MISSED_CRITICAL',
        allergies: 'পেনিসিলিন',
        mealTimes: { ...MEAL_TIMES, morning: '07:30' },
        quietHours: { start: '22:00', end: '06:00' },
        phoneLinked: true,
        myRole: 'ADMIN',
        links: [
          { id: nid('lnk'), userId: nid('usr'), name: 'বাবা', role: 'VIEWER' },
          { id: nid('lnk'), userId, name: 'আমি (সালমা)', role: 'ADMIN' },
          {
            id: nid('lnk'),
            userId: nid('usr'),
            name: 'ভাই (কামাল)',
            role: 'CAREGIVER',
            isSecondaryCaregiver: true,
          },
        ],
      },
      {
        id: motherId,
        name: 'মা (রহিমা বেগম)',
        relationship: 'MOTHER',
        age: 62,
        avatar: '👵',
        status: 'OK',
        allergies: '',
        mealTimes: { ...MEAL_TIMES },
        quietHours: { start: '22:00', end: '06:00' },
        phoneLinked: false,
        myRole: 'CAREGIVER',
        links: [{ id: nid('lnk'), userId, name: 'আমি (সালমা)', role: 'CAREGIVER' }],
      },
    );
    w.doses.push(...seedDoses(fatherId, 'father', now), ...seedDoses(motherId, 'mother', now));
    seedPrescription(
      w,
      fatherId,
      7,
      [
        ['Metformin', '500mg', '1+1+1', 30, 'PC'],
        ['Seclo', '20mg', '1+0+0', 30, 'AC'],
      ],
      now,
    );
    seedPrescription(
      w,
      fatherId,
      20,
      [
        ['Amlodipine', '5mg', '0+1+0', 60, 'PC'],
        ['Atorvastatin', '10mg', '0+0+1', 60, 'PC'],
      ],
      now,
    );
    seedPrescription(w, motherId, 7, [['Napa Extra', '500mg', '1+0+1', 14, 'PC']], now);
    // Make the father's most recent past critical dose overdue so the escalation card and amber state show.
    const overdue = [...w.doses]
      .filter((d) => d.profileId === fatherId && d.isCritical && new Date(d.dueAt).getTime() < now)
      .sort((a, b) => b.dueAt.localeCompare(a.dueAt))[0];
    if (overdue) {
      overdue.status = 'SCHEDULED';
      overdue.takenAt = null;
      w.alerts.push({
        id: nid('alr'),
        type: 'MISSED_DOSE',
        createdAt: new Date(now - 20 * MIN).toISOString(),
        profileId: fatherId,
        profileName: 'বাবা (আবুল কালাম)',
        title: 'জরুরি ওষুধ মিস হয়েছে',
        doseId: overdue.id,
        medicine: overdue.medicine,
        dueAt: overdue.dueAt,
        overdueMinutes: Math.max(30, Math.round((now - new Date(overdue.dueAt).getTime()) / MIN)),
        callPhone: '01711000111',
        acknowledged: false,
      });
    }
    w.alerts.push(
      {
        id: nid('alr'),
        type: 'REFILL_DUE',
        createdAt: new Date(now - 5 * 60 * MIN).toISOString(),
        profileId: fatherId,
        profileName: 'বাবা (আবুল কালাম)',
        title: 'ওষুধ শেষ হয়ে আসছে',
        body: 'Metformin 500mg আর ২ দিনের মতো আছে। রিফিল করুন।',
        acknowledged: false,
      },
      {
        id: nid('alr'),
        type: 'FOLLOW_UP',
        createdAt: new Date(now - 24 * 60 * MIN).toISOString(),
        profileId: motherId,
        profileName: 'মা (রহিমা বেগম)',
        title: 'ফলো-আপ অ্যাপয়েন্টমেন্ট',
        body: 'ডাক্তারের সাথে দেখা করার তারিখ কাল।',
        acknowledged: false,
      },
      {
        id: nid('alr'),
        type: 'WEEKLY_DIGEST',
        createdAt: new Date(now - 48 * 60 * MIN).toISOString(),
        profileId: fatherId,
        profileName: 'বাবা (আবুল কালাম)',
        title: 'সাপ্তাহিক সারসংক্ষেপ',
        body: `এই সপ্তাহে বাবা ${toBn(92)}% ওষুধ সময়মতো খেয়েছেন।`,
        acknowledged: true,
        acknowledgedAt: new Date(now - 40 * 60 * MIN).toISOString(),
      },
      {
        id: nid('alr'),
        type: 'SMS_FAILURE',
        createdAt: new Date(now - 90 * MIN).toISOString(),
        profileId: fatherId,
        profileName: 'বাবা (আবুল কালাম)',
        title: 'এসএমএস পৌঁছায়নি',
        body: 'জরুরি ওষুধের এসএমএস বাবার ফোনে পৌঁছায়নি। ফোন করে জানান।',
        callPhone: '01711000111',
        acknowledged: false,
      },
    );
  } else {
    w.alerts.push({
      id: nid('alr'),
      type: 'REFILL_DUE',
      createdAt: new Date(now - 3 * 60 * MIN).toISOString(),
      profileId: selfId,
      profileName: 'আমি',
      title: 'ওষুধ শেষ হয়ে আসছে',
      body: 'Amlodipine 5mg আর ২ দিনের মতো আছে।',
      acknowledged: false,
    });
  }

  worlds.set(email, w);
  worldsById.set(userId, w);
  return w;
}

function worldFor(token: string | null): World | null {
  if (!token?.startsWith('mock.')) return null;
  return worldsById.get(token.split('.')[1] ?? '') ?? null;
}

// ---------------------------------------------------------------------------------------------
// Handlers

type Handler = (req: MockReq, params: string[], w: World) => Promise<MockRes> | MockRes;
interface Route {
  method: string;
  re: RegExp;
  auth: boolean;
  handler: Handler;
  key: string;
}
const routes: Route[] = [];
const route = (method: string, pattern: string, auth: boolean, handler: Handler) =>
  routes.push({
    method,
    key: `${method} ${pattern}`,
    re: new RegExp(`^${pattern.replace(/:[a-zA-Z]+/g, '([^/]+)')}$`),
    auth,
    handler,
  });

const bodyOf = <T>(req: MockReq) => (req.body ?? {}) as T;
const newest = (a: string, b: string) => b.localeCompare(a);

// ---- auth: one password account per email (family OR pharmacy); an emailed code at sign-up, on a
// new device, for a password reset and for step-up. No Applink call: the number is asked for Premium.
type Purpose = 'SIGNUP' | 'LOGIN' | 'RESET';
const otpState = new Map<string, { sentAt: number; purpose: Purpose }>();
const accounts = new Map<
  string,
  { password: string; name: string | null; accountType: 'INDIVIDUAL' | 'PHARMACY' }
>([[DEMO_ADMIN, { password: DEMO_PASSWORD, name: 'ডেমো অ্যাডমিন', accountType: 'INDIVIDUAL' }]]);
const deviceTokens = new Map<string, string>(); // token -> email
const emailOf = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const maskEmail = (e: string) => {
  const at = e.lastIndexOf('@');
  return `${e.slice(0, Math.min(2, at))}***${e.slice(at)}`;
};

/** The Applink failure endings, so every Premium number error state can be shown. */
function numberProblem(msisdn: string): MockRes | null {
  if (!/^01[3-9]\d{8}$/.test(msisdn)) return fail(422, 'NUMBER_NOT_ACCEPTED');
  if (msisdn.endsWith('1111')) return fail(422, 'NUMBER_NOT_ACCEPTED');
  if (msisdn.endsWith('9999')) return fail(403, 'NUMBER_BLOCKED');
  if (msisdn.endsWith('0000')) return fail(403, 'NOT_ON_TEST_LIST');
  if (msisdn.endsWith('5555')) return fail(503, 'SERVICE_TROUBLE');
  return null;
}

async function sendCode(email: string, purpose: Purpose): Promise<MockRes> {
  if (!isEmail(email)) return fail(422, 'INVALID_EMAIL');
  await sleep(500);
  otpState.set(email, { sentAt: Date.now(), purpose });
  return ok({ success: true, maskedEmail: maskEmail(email), expiresInSeconds: 600 });
}

function checkCode(email: string, otp: string, purpose: Purpose): MockRes | null {
  const st = otpState.get(email);
  if (!st || st.purpose !== purpose || Date.now() - st.sentAt > 10 * MIN) {
    return fail(410, 'OTP_EXPIRED');
  }
  if (otp !== EMAIL_OTP) return fail(401, 'OTP_WRONG');
  otpState.delete(email);
  return null;
}

function session(email: string, opts: { trustDevice: boolean }) {
  const acct = accounts.get(email);
  const w = ensureWorld(email, acct?.accountType);
  let deviceToken: string | undefined;
  if (opts.trustDevice) {
    deviceToken = `mockdev.${w.userId}.${Math.random().toString(36).slice(2, 12)}`;
    deviceTokens.set(deviceToken, email);
  }
  return {
    success: true,
    token: `mock.${w.userId}.access`,
    refreshToken: `mock.${w.userId}.refresh`,
    user: {
      id: w.userId,
      email,
      msisdn: w.msisdn ? `88${w.msisdn}` : null,
      role: w.role,
      name: acct?.name ?? null,
      isAdmin: w.isAdmin,
    },
    ...(deviceToken ? { deviceToken } : {}),
    circle: { id: w.circleId, tier: w.tier, memberCount: w.profiles.length },
  };
}

const existsError = (email: string) =>
  fail(
    409,
    accounts.get(email)?.accountType === 'PHARMACY'
      ? 'ACCOUNT_EXISTS_PHARMACY'
      : 'ACCOUNT_EXISTS_FAMILY',
  );

type SignupBody = {
  email: string;
  accountType: 'INDIVIDUAL' | 'PHARMACY';
  name: string;
  password: string;
  otp?: string;
};

route('POST', '/auth/signup/request', false, async (req) => {
  const b = bodyOf<SignupBody>(req);
  const email = emailOf(b.email);
  if (!b.name?.trim() || !b.accountType) return fail(400, 'INVALID_INPUT');
  if (!isEmail(email)) return fail(422, 'INVALID_EMAIL');
  if ((b.password ?? '').length < 8) return fail(422, 'WEAK_PASSWORD');
  if (accounts.has(email)) return existsError(email);
  return sendCode(email, 'SIGNUP');
});

route('POST', '/auth/signup/verify', false, async (req) => {
  const b = bodyOf<SignupBody>(req);
  const email = emailOf(b.email);
  if (accounts.has(email)) return existsError(email);
  const bad = checkCode(email, b.otp ?? '', 'SIGNUP');
  if (bad) return bad;
  await sleep(400);
  accounts.set(email, { password: b.password, name: b.name.trim(), accountType: b.accountType });
  return ok(session(email, { trustDevice: true }));
});

// Sign-in is not checked in the mock: any email and any password go straight in, with no code
// step. An email with no account yet gets a family account on the spot. (The live server checks the
// password and emails a code on a new device; sign-up and reset still show the code screen here.)
route('POST', '/auth/login', false, async (req) => {
  const b = bodyOf<{ email: string; password: string; deviceToken?: string }>(req);
  const email = emailOf(b.email);
  if (!isEmail(email)) return fail(401, 'WRONG_CREDENTIALS');
  await sleep(400);
  if (!accounts.has(email)) {
    accounts.set(email, { password: b.password ?? '', name: null, accountType: 'INDIVIDUAL' });
  }
  return ok({ ...session(email, { trustDevice: true }), otpRequired: false });
});

route('POST', '/auth/login/verify', false, async (req) => {
  const b = bodyOf<{ email: string; otp: string }>(req);
  const email = emailOf(b.email);
  if (!accounts.has(email)) return fail(410, 'OTP_EXPIRED');
  const bad = checkCode(email, b.otp, 'LOGIN');
  if (bad) return bad;
  return ok(session(email, { trustDevice: true }));
});

route('POST', '/auth/password/reset/request', false, async (req) => {
  const email = emailOf(bodyOf<{ email: string }>(req).email);
  if (!isEmail(email)) return fail(422, 'INVALID_EMAIL');
  if (!accounts.has(email)) return fail(404, 'NO_ACCOUNT');
  return sendCode(email, 'RESET');
});

route('POST', '/auth/password/reset/verify', false, async (req) => {
  const b = bodyOf<{ email: string; otp: string; password: string }>(req);
  const email = emailOf(b.email);
  const acct = accounts.get(email);
  if (!acct) return fail(410, 'OTP_EXPIRED');
  if ((b.password ?? '').length < 8) return fail(422, 'WEAK_PASSWORD');
  const bad = checkCode(email, b.otp, 'RESET');
  if (bad) return bad;
  acct.password = b.password;
  for (const [token, owner] of deviceTokens) if (owner === email) deviceTokens.delete(token);
  return ok(session(email, { trustDevice: true }));
});

route('POST', '/auth/refresh', false, (req) => {
  const { refreshToken } = bodyOf<{ refreshToken: string }>(req);
  const m = /^mock\.([^.]+)\.refresh$/.exec(refreshToken ?? '');
  if (!m?.[1] || !worldsById.has(m[1])) return fail(401, 'UNAUTHORIZED');
  return ok({ token: `mock.${m[1]}.access`, refreshToken });
});
route('POST', '/auth/logout', true, () => ok({ success: true }));
// ---- member phones: the admin makes a one-time code; the member's phone signs in with it and sees
// only that member (plus the members the admin picked, read only). Mirrors apps/api members.ts.
interface MemberDev {
  id: string;
  userId: string;
  profileId: string;
  alsoSees: string[];
  code: string | null;
  codeExpires: number;
  createdAt: string;
  pairedAt: string | null;
  lastSeenAt: string | null;
}
const memberDevs = new Map<string, MemberDev>();
const devView = (d: MemberDev) => ({
  id: d.id,
  status: d.pairedAt ? 'CONNECTED' : 'PENDING',
  alsoSees: d.alsoSees,
  createdAt: d.createdAt,
  pairedAt: d.pairedAt,
  lastSeenAt: d.lastSeenAt,
});
const MEMBER_TOKEN = /^mock\.([^.]+)\.member\.([^.]+)\.(access|refresh)$/;
function memberOf(token: string | null): MemberDev | null {
  const m = MEMBER_TOKEN.exec(token ?? '');
  const d = m?.[2] ? memberDevs.get(m[2]) : undefined;
  return d?.pairedAt && worldsById.has(d.userId) ? d : null;
}
/** Same list as apps/api/src/auth/guard.ts MEMBER_ROUTES. */
const MEMBER_ROUTES = new Set([
  'GET /circles',
  'GET /doses/today',
  'POST /doses/:id/action',
  'GET /profiles/:id/appointments',
  'GET /profiles/:id/prescriptions',
  'GET /reports',
  'GET /reports/:id',
  'GET /insights/:id',
  'GET /drugs/search',
  'GET /drugs/generics',
  'GET /pharmacies',
]);
let memberAttempts: number[] = [];

route('POST', '/auth/member/pair', false, async (req) => {
  await sleep(300);
  const now = Date.now();
  memberAttempts = memberAttempts.filter((t) => now - t < 15 * MIN);
  if (memberAttempts.length >= 10) return fail(429, 'RATE_LIMITED');
  memberAttempts.push(now);
  const { code } = bodyOf<{ code: string }>(req);
  if (!/^\d{6}$/.test(code ?? '')) return fail(400, 'INVALID_CODE');
  let d = [...memberDevs.values()].find((x) => x.code && x.code === code);
  if (!d) {
    // Mock only: any other six digits connect as the demo family's first member, so the screen
    // can be tried without first making a code in the same page.
    const demo = ensureWorld(DEMO_ADMIN);
    const first = demo.profiles.find((p) => p.relationship !== 'SELF');
    if (!first) return fail(400, 'INVALID_CODE');
    d = {
      id: nid('mdv'),
      userId: demo.userId,
      profileId: first.id,
      alsoSees: [],
      code,
      codeExpires: now + 15 * MIN,
      createdAt: new Date(now).toISOString(),
      pairedAt: null,
      lastSeenAt: null,
    };
    memberDevs.set(d.id, d);
  }
  if (d.codeExpires < now) return fail(400, 'INVALID_CODE');
  const w = worldsById.get(d.userId);
  const p = w?.profiles.find((x) => x.id === d.profileId);
  if (!w || !p) return fail(400, 'INVALID_CODE');
  d.code = null;
  d.pairedAt = d.lastSeenAt = new Date(now).toISOString();
  const base = `mock.${w.userId}.member.${d.id}`;
  return ok({
    success: true,
    token: `${base}.access`,
    refreshToken: `${base}.refresh`,
    user: { id: d.id, email: null, msisdn: null, role: 'FAMILY_MEMBER', name: p.name },
    circle: null,
  });
});
route('POST', '/auth/member/refresh', false, (req) => {
  const { refreshToken } = bodyOf<{ refreshToken: string }>(req);
  const d = refreshToken?.endsWith('.refresh') ? memberOf(refreshToken) : null;
  if (!d) return fail(401, 'INVALID_REFRESH');
  return ok({ token: refreshToken.replace(/\.refresh$/, '.access'), refreshToken });
});
route('POST', '/auth/member/logout', false, (req) => {
  const d = memberOf(req.token);
  if (d) memberDevs.delete(d.id);
  return ok({ success: true });
});

function adminProfile(w: World, id: string | undefined) {
  if (w.role !== 'FAMILY_ADMIN') return null;
  return w.profiles.find((x) => x.id === id) ?? null;
}
function sameFamily(w: World, ids: string[] | undefined): string[] | null {
  const list = [...new Set(ids ?? [])];
  return list.every((id) => w.profiles.some((p) => p.id === id)) ? list : null;
}
route('POST', '/profiles/:id/member-devices', true, (req, [id], w) => {
  const p = adminProfile(w, id);
  if (!p) return fail(403, 'FORBIDDEN');
  if (p.relationship === 'SELF') return fail(409, 'OWN_PROFILE');
  const alsoSees = sameFamily(w, bodyOf<{ alsoSees?: string[] }>(req).alsoSees);
  if (!alsoSees) return fail(400, 'ALSO_SEES');
  for (const d of memberDevs.values())
    if (d.profileId === p.id && !d.pairedAt) memberDevs.delete(d.id);
  const now = Date.now();
  const d: MemberDev = {
    id: nid('mdv'),
    userId: w.userId,
    profileId: p.id,
    alsoSees: alsoSees.filter((x) => x !== p.id),
    code: String(Math.floor(100000 + Math.random() * 900000)),
    codeExpires: now + 15 * MIN,
    createdAt: new Date(now).toISOString(),
    pairedAt: null,
    lastSeenAt: null,
  };
  memberDevs.set(d.id, d);
  return ok(
    { device: devView(d), code: d.code, expiresAt: new Date(d.codeExpires).toISOString() },
    201,
  );
});
route('GET', '/profiles/:id/member-devices', true, (_req, [id], w) => {
  const p = adminProfile(w, id);
  if (!p) return fail(403, 'FORBIDDEN');
  const now = Date.now();
  const devices = [...memberDevs.values()]
    .filter((d) => d.profileId === p.id && (d.pairedAt || d.codeExpires > now))
    .map(devView);
  return ok({ devices });
});
route('PUT', '/member-devices/:id', true, (req, [id], w) => {
  const d = memberDevs.get(id ?? '');
  if (!d || d.userId !== w.userId || w.role !== 'FAMILY_ADMIN') return fail(404, 'NOT_FOUND');
  const alsoSees = sameFamily(w, bodyOf<{ alsoSees?: string[] }>(req).alsoSees);
  if (!alsoSees) return fail(400, 'ALSO_SEES');
  d.alsoSees = alsoSees.filter((x) => x !== d.profileId);
  return ok(devView(d));
});
route('DELETE', '/member-devices/:id', true, (_req, [id], w) => {
  const d = memberDevs.get(id ?? '');
  if (!d || d.userId !== w.userId || w.role !== 'FAMILY_ADMIN') return fail(404, 'NOT_FOUND');
  memberDevs.delete(d.id);
  return ok({ success: true });
});
route('POST', '/auth/step-up/request', true, async (_req, _p, w) => {
  await sleep(300);
  w.stepUp = false;
  return ok({ success: true });
});
route('POST', '/auth/step-up/verify', true, (req, _p, w) => {
  const { otp } = bodyOf<{ otp: string }>(req);
  if (otp !== EMAIL_OTP) return fail(401, 'OTP_WRONG');
  w.stepUp = true;
  return ok({ stepUpToken: `stepup.${w.userId}` });
});

// ---- circles
const maxProfiles = (w: World) => (w.tier === 'PREMIUM' ? 7 : 2);

route('GET', '/circles', true, (_req, _p, w) => {
  const now = Date.now();
  const profiles = w.profiles.map((p) => ({ ...p, adherenceRate: adherence(w, p.id, now) }));
  return ok({
    circle: {
      id: w.circleId,
      tier: w.tier,
      memberCount: w.profiles.length,
      maxProfiles: maxProfiles(w),
      // Mirrors the live default (FAMILY_PHONE_LINKING=off): one verified number per family.
      phoneLinking: false,
    },
    profiles,
  });
});

route('POST', '/profiles', true, (req, _p, w) => {
  if (w.profiles.length >= maxProfiles(w)) return fail(402, 'PAYMENT_REQUIRED', 'PREMIUM');
  const b = bodyOf<{
    name: string;
    age?: number;
    relationship: string;
    msisdn?: string;
    mealTimes?: Profile['mealTimes'];
  }>(req);
  const p: Profile = {
    id: nid('prf'),
    name: b.name,
    relationship: b.relationship,
    age: b.age ?? null,
    avatar:
      b.relationship === 'FATHER'
        ? '👴'
        : b.relationship === 'MOTHER'
          ? '👵'
          : b.relationship === 'DAUGHTER'
            ? '👧'
            : b.relationship === 'SON'
              ? '👦'
              : '🙂',
    status: 'OK',
    allergies: '',
    mealTimes: b.mealTimes ?? { ...MEAL_TIMES },
    quietHours: { start: '22:00', end: '06:00' },
    phoneLinked: false,
    myRole: 'ADMIN',
    links: [{ id: nid('lnk'), userId: w.userId, name: 'আমি', role: 'ADMIN' }],
  };
  w.profiles.push(p);
  return ok(p, 201);
});

route('PUT', '/profiles/:id', true, (req, [id], w) => {
  const p = w.profiles.find((x) => x.id === id);
  if (!p) return fail(404, 'NOT_FOUND');
  Object.assign(p, bodyOf<Partial<Profile>>(req));
  return ok(p);
});

route('POST', '/profiles/:id/link/request', true, async () => {
  await sleep(400);
  return ok({ success: true });
});
route('POST', '/profiles/:id/link/verify', true, (req, [id], w) => {
  const { otp } = bodyOf<{ otp: string }>(req);
  if (otp !== OTP) return fail(400, 'OTP_WRONG');
  const p = w.profiles.find((x) => x.id === id);
  if (p) p.phoneLinked = true;
  return ok({ success: true });
});
route('POST', '/links', true, (req, _p, w) => {
  const { profileId, role } = bodyOf<{ profileId: string; role: 'ADMIN' | 'CAREGIVER' | 'VIEWER' }>(
    req,
  );
  const p = w.profiles.find((x) => x.id === profileId);
  if (!p) return fail(404, 'NOT_FOUND');
  p.links = [...(p.links ?? []), { id: nid('lnk'), userId: nid('usr'), name: 'নতুন সদস্য', role }];
  return ok({ success: true });
});
route('DELETE', '/profiles/:id', true, (_req, [id], w) => {
  const p = w.profiles.find((x) => x.id === id);
  if (!p) return fail(404, 'NOT_FOUND');
  if (p.relationship === 'SELF') return fail(409, 'OWN_PROFILE');
  w.profiles = w.profiles.filter((x) => x.id !== id);
  w.doses = w.doses.filter((d) => d.profileId !== id);
  for (const d of memberDevs.values()) if (d.profileId === id) memberDevs.delete(d.id);
  return ok({ success: true });
});
route('PUT', '/links/:id', true, (req, [id], w) => {
  const { role } = bodyOf<{ role: 'ADMIN' | 'CAREGIVER' | 'VIEWER' }>(req);
  for (const p of w.profiles) for (const l of p.links ?? []) if (l.id === id) l.role = role;
  return ok({ success: true });
});
route('DELETE', '/links/:id', true, (_req, [id], w) => {
  for (const p of w.profiles) p.links = (p.links ?? []).filter((l) => l.id !== id);
  return ok({ success: true });
});
route('PUT', '/profiles/:id/secondary-caregiver', true, (req, [id], w) => {
  const { linkId } = bodyOf<{ linkId: string }>(req);
  const p = w.profiles.find((x) => x.id === id);
  for (const l of p?.links ?? []) l.isSecondaryCaregiver = l.id === linkId;
  return ok({ success: true });
});

route('POST', '/devices', true, () => ok({ success: true }));

// ---- prescriptions
const SAMPLE_ITEMS = [
  {
    tempId: 'tmp_1',
    brandName: 'Napa Extra',
    genericName: 'Paracetamol + Caffeine',
    strength: '500mg+65mg',
    form: 'Tablet',
    pattern: '1+0+1',
    mealRelation: 'PC' as const,
    durationDays: 5,
    confidence: 0.94,
    isCritical: false,
  },
  {
    tempId: 'tmp_2',
    brandName: 'Seclo',
    genericName: 'Omeprazole',
    strength: '20mg',
    form: 'Capsule',
    pattern: '1+0+0',
    mealRelation: 'AC' as const,
    durationDays: 14,
    confidence: 0.98,
    isCritical: false,
  },
  {
    tempId: 'tmp_3',
    brandName: 'Alatrol',
    genericName: 'Cetirizine',
    strength: '10mg',
    form: 'Tablet',
    pattern: '0+0+1',
    mealRelation: 'PC' as const,
    durationDays: 7,
    confidence: 0.82,
    isCritical: false,
  },
];

const SAMPLE_CLINICAL_NOTES: PrescriptionClinicalNotes = {
  doctorName: 'Dr. Mahmudul Hasan',
  specialty: 'Medicine',
  symptoms: ['Fever', 'Acidity', 'Sneezing'],
  diagnosis: 'Viral Fever with Gastritis',
  vitals: ['Temp 100.4 F', 'BP 120/80 mmHg'],
  investigations: ['CBC'],
  advice: ['Drink plenty of water', 'Take adequate rest'],
  followUp: 'After 7 days',
};

function buildMockPrescriptionSummary(
  items: ConfirmItem[],
  notes?: PrescriptionClinicalNotes | null,
  now = Date.now(),
): PrescriptionStructuredSummary {
  const names = items.map((i) =>
    i.dosageStrength ? `${i.brandName} ${i.dosageStrength}` : i.brandName,
  );
  const symptoms = notes?.symptoms?.filter(Boolean) ?? [];
  const diagnosis = notes?.diagnosis?.trim();
  const followUp = notes?.followUp?.trim();
  const doctorName = notes?.doctorName?.trim();

  const bnParts: string[] = [];
  if (doctorName) bnParts.push(`${doctorName}-এর প্রেসক্রিপশন অনুযায়ী`);
  if (diagnosis) {
    bnParts.push(
      `${diagnosis}-এর জন্য মোট ${toBn(items.length)}টি ওষুধ দেওয়া হয়েছে: ${names.join(', ')}।`,
    );
  } else if (symptoms.length > 0) {
    bnParts.push(
      `${symptoms.join(', ')} লক্ষণের জন্য মোট ${toBn(items.length)}টি ওষুধ দেওয়া হয়েছে: ${names.join(', ')}।`,
    );
  } else {
    bnParts.push(
      `এই প্রেসক্রিপশনে মোট ${toBn(items.length)}টি ওষুধ নিশ্চিত করা হয়েছে: ${names.join(', ')}।`,
    );
  }
  if (followUp) bnParts.push(`ফলো-আপ: ${followUp}।`);

  const enParts: string[] = [];
  const docPrefix = doctorName ? `Per ${doctorName}'s prescription, ` : '';
  if (diagnosis) {
    enParts.push(
      `${docPrefix}${items.length} medicines (${names.join(', ')}) were prescribed for ${diagnosis}.`,
    );
  } else if (symptoms.length > 0) {
    enParts.push(
      `${docPrefix}${items.length} medicines (${names.join(', ')}) were prescribed for ${symptoms.join(', ')}.`,
    );
  } else {
    enParts.push(`${docPrefix}${items.length} confirmed medicines: ${names.join(', ')}.`);
  }
  if (followUp) enParts.push(`Follow-up: ${followUp}.`);

  return {
    overviewBn: bnParts.join(' '),
    overviewEn: enParts.join(' '),
    medicineGuides: items.map((i) => {
      const drug = drugByName(i.brandName);
      return {
        brandName: i.brandName,
        dosageStrength: i.dosageStrength,
        ...(drug?.generic ? { genericName: drug.generic } : {}),
        scheduleBn: `${toBn(i.parsedPattern)} · ${relationText(i.mealRelation)} · ${toBn(i.durationDays)} দিন`,
        scheduleEn: `${i.parsedPattern} · ${i.mealRelation} · ${i.durationDays} days`,
        isCritical: i.isCritical,
      };
    }),
    generatedAt: new Date(now).toISOString(),
    usedFallback: false,
  };
}

route('POST', '/prescriptions/upload-and-parse', true, async (_req, _p, w) => {
  if (w.tier === 'FREE' && w.scans >= FREE_SCAN_LIMIT) {
    if (w.scanCredits <= 0) return fail(402, 'PAYMENT_REQUIRED', 'SCAN');
    w.scanCredits -= 1;
  }
  await sleep(1800);
  w.scans += 1;
  return ok({
    draftPrescriptionId: nid('pre_draft'),
    transcribedText:
      'C/C: Fever, Acidity, Sneezing\nTab Napa Extra 1+0+1 BDPC 5 days\nCap Seclo 20mg 1+0+0 30m AC 14 days\nTab Alatrol 10mg 0+0+1 PC 7 days\nFollow-up: After 7 days',
    extractedItems: SAMPLE_ITEMS,
    clinicalNotes: SAMPLE_CLINICAL_NOTES,
  });
});

const SLOT_ORDER3 = ['morning', 'noon', 'night'] as const;
const SLOT_ORDER4 = ['morning', 'noon', 'evening', 'night'] as const;

route('POST', '/prescriptions/:id/confirm', true, async (req, [id], w) => {
  const b = bodyOf<{
    profileId: string;
    items: ConfirmItem[];
    clinicalNotes?: PrescriptionClinicalNotes;
  }>(req);
  const profile = w.profiles.find((p) => p.id === b.profileId);
  if (!profile) return fail(404, 'NOT_FOUND');
  await sleep(700);
  const now = Date.now();
  const day = dhakaDateKey(now);
  let events = 0;
  let first: string | null = null;
  const phrases: string[] = [];
  const prescriptionId = nid('pre_confirmed');
  for (const item of b.items) {
    const slots = item.parsedPattern === 'SOS' ? [] : item.parsedPattern.split('+');
    const order = slots.length === 4 ? SLOT_ORDER4 : SLOT_ORDER3;
    const perDay = slots.filter((s) => s !== '0').length;
    events += perDay * item.durationDays;
    const drug = drugByName(item.brandName);
    // The whole course, like the server (capped at the 14 days the Schedule tab looks ahead).
    const courseDays = Math.min(Math.max(item.durationDays, 1), 14);
    slots.forEach((s, i) => {
      if (s === '0') return;
      // Like the schedule engine: before sleep is an hour after the night meal, waking an hour
      // before the morning one (the real server also refuses them for more than one dose a day).
      const rel = item.mealRelation;
      const slot = rel === 'BEFORE_SLEEP' ? 'night' : rel === 'AFTER_WAKING' ? 'morning' : order[i];
      const anchor = profile.mealTimes[slot ?? 'morning'];
      const shift =
        rel === 'AC'
          ? -30
          : rel === 'PC'
            ? 30
            : rel === 'BEFORE_SLEEP'
              ? 60
              : rel === 'AFTER_WAKING'
                ? -60
                : 0;
      // Its own clock times, one per dose in the order of the pattern (not related to food).
      const picked =
        item.times?.length === perDay
          ? item.times[slots.slice(0, i).filter((x) => x !== '0').length]
          : undefined;
      const hhmm = picked ?? hhmmShift(anchor, shift);
      for (let off = 0; off < courseDays; off++) {
        const dose = makeDose(
          b.profileId,
          off === 0 ? day : dhakaDateKey(now + off * DAY),
          hhmm,
          `${item.brandName} ${item.dosageStrength}`,
          item.mealRelation,
          item.isCritical,
          now,
        );
        dose.medicine = `${item.brandName} ${item.dosageStrength}`;
        if (drug) dose.medicineBn = drug.nameBn;
        dose.status = 'SCHEDULED';
        dose.takenAt = null;
        w.doses.push({ ...dose, prescriptionId });
        if (!first || dose.dueAt < first) first = dose.dueAt;
      }
    });
    const name = drug?.nameBn ?? item.brandName;
    phrases.push(`${name} ${toBn(item.parsedPattern)} ${relationText(item.mealRelation)}`.trim());
  }
  const clinicalNotes = b.clinicalNotes ?? null;
  const summary = buildMockPrescriptionSummary(b.items, clinicalNotes, now);
  w.prescriptions.unshift({
    id: prescriptionId,
    profileId: profile.id,
    profileName: profile.name,
    confirmedAt: new Date(now).toISOString(),
    active: true,
    scanned: id !== 'new',
    items: b.items.map((i) => ({
      brandName: i.brandName,
      strength: i.dosageStrength || null,
      form: i.form || null,
      pattern: i.parsedPattern,
      mealRelation: i.mealRelation,
      ...(i.times?.length ? { times: i.times } : {}),
      durationDays: i.durationDays ?? null,
      asNeeded: i.parsedPattern === 'SOS',
      isCritical: i.isCritical,
      courseEndsOn:
        i.parsedPattern === 'SOS'
          ? null
          : dhakaDateKey(now + (Math.max(i.durationDays, 1) - 1) * DAY),
    })),
    clinicalNotes,
    summary,
  });
  return ok(
    {
      prescriptionId,
      status: 'CONFIRMED',
      scheduledEventsCount: events,
      firstDoseAt: first,
      banglaSummary: `আপনার প্রেসক্রিপশনের জন্য মোট ${toBn(b.items.length)}টি ওষুধ শিডিউল করা হয়েছে। ${phrases.join('; ')}।`,
      clinicalNotes,
      summary,
    },
    201,
  );
});

/** "I just took it": a dose due and taken now. Like the API, it is no prescription. */
route('POST', '/profiles/:id/quick-dose', true, async (req, [id], w) => {
  const profile = w.profiles.find((p) => p.id === id);
  if (!profile) return fail(404, 'NOT_FOUND');
  if (profile.myRole === 'VIEWER') return fail(403, 'FORBIDDEN');
  const b = quickDoseBody.safeParse(req.body);
  if (!b.success) return fail(400, 'INVALID_INPUT');
  await sleep(300);
  const now = new Date().toISOString();
  const { brandName, dosageStrength, form } = b.data;
  const dose: Dose & { profileId: string } = {
    id: nid('dose'),
    profileId: profile.id,
    dueAt: now,
    medicine: [brandName, dosageStrength].filter(Boolean).join(' '),
    ...(dosageStrength ? { strength: dosageStrength } : {}),
    ...(form ? { form } : {}),
    instructions: '',
    mealRelation: 'NONE',
    status: 'TAKEN',
    takenAt: now,
    isCritical: false,
  };
  w.doses.push(dose);
  return ok({ dose }, 201);
});

/** A mock prescription as the list and detail endpoints send it. */
const summaryOf = ({
  id,
  profileId,
  confirmedAt,
  active,
  items,
  clinicalNotes,
  summary,
}: World['prescriptions'][number]): PrescriptionSummary => ({
  id,
  profileId,
  confirmedAt,
  active,
  items,
  clinicalNotes: clinicalNotes ?? null,
  summary: summary ?? null,
});

route('GET', '/profiles/:id/prescriptions', true, (_req, [id], w) =>
  w.profiles.some((p) => p.id === id)
    ? ok({
        prescriptions: w.prescriptions
          .filter((p) => p.profileId === id)
          .sort((a, b) => newest(a.confirmedAt, b.confirmedAt))
          .map(summaryOf),
      })
    : fail(404, 'NOT_FOUND'),
);

route('GET', '/prescriptions/:id', true, (_req, [id], w) => {
  const rx = w.prescriptions.find((p) => p.id === id);
  if (!rx || !w.profiles.some((p) => p.id === rx.profileId)) return fail(404, 'NOT_FOUND');
  return ok(summaryOf(rx));
});

route('PUT', '/prescriptions/:id/active', true, (req, [id], w) => {
  const rx = w.prescriptions.find((p) => p.id === id);
  const profile = w.profiles.find((p) => p.id === rx?.profileId);
  if (!rx || !profile) return fail(404, 'NOT_FOUND');
  if (profile.myRole === 'VIEWER') return fail(403, 'FORBIDDEN');
  const { active } = bodyOf<{ active: boolean }>(req);
  const now = Date.now();
  if (rx.active !== active) {
    rx.active = active;
    // Like the API: off holds what is unanswered; on releases only what is still to come.
    for (const d of w.doses) {
      if (d.prescriptionId !== id) continue;
      if (!active) d.held = d.status === 'SCHEDULED' || d.status === 'SNOOZED';
      else if (new Date(d.dueAt).getTime() > now) d.held = false;
    }
    const heldIds = new Set(w.doses.filter((d) => d.held).map((d) => d.id));
    w.alerts = w.alerts.filter((a) => !a.doseId || !heldIds.has(a.doseId));
    if (
      !w.doses.some(
        (d) => d.profileId === profile.id && !d.held && d.isCritical && overdueOf(d, now),
      )
    )
      profile.status = 'OK';
  }
  return ok(summaryOf(rx));
});

// ---- doses
function overdueOf(d: Dose, now: number) {
  return d.status === 'SCHEDULED' && new Date(d.dueAt).getTime() < now;
}

route('GET', '/doses/today', true, (req, _p, w) => {
  const now = Date.now();
  const pid = (req.query.profileId as string | undefined) ?? w.profiles[0]?.id;
  // The same window as the server: `days` days from today, or from `from` (up to 30 days back).
  const days = Number(req.query.days ?? 1);
  const from = (req.query.from as string | undefined) ?? dhakaDateKey(now);
  const start = new Date(`${from}T00:00:00+06:00`).getTime();
  const todayStart = new Date(`${dhakaDateKey(now)}T00:00:00+06:00`).getTime();
  if (!Number.isInteger(days) || days < 1 || days > 14) return fail(400, 'INVALID_INPUT', 'DAYS');
  if (Number.isNaN(start) || start < todayStart - 30 * DAY || start >= todayStart + 14 * DAY) {
    return fail(400, 'INVALID_INPUT', 'FROM');
  }
  const list = w.doses
    .filter((d) => {
      const due = new Date(d.dueAt).getTime();
      return !d.held && d.profileId === pid && due >= start && due < start + days * DAY;
    })
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return ok({
    date: dhakaDateKey(now),
    timezone: 'Asia/Dhaka',
    doses: list,
    adherenceRate: pid ? adherence(w, pid, now) : null,
  });
});

route('POST', '/doses/:id/action', true, async (req, [id], w) => {
  const d = w.doses.find((x) => x.id === id);
  if (!d) return fail(404, 'NOT_FOUND');
  if (d.held) return fail(409, 'DOSE_CLOSED');
  const b = bodyOf<{ action: 'TAKEN' | 'SNOOZE' | 'SKIP'; snoozeMinutes?: number }>(req);
  const now = Date.now();
  // Like the API: no answer until the dose is DOSE_ACTABLE_BEFORE_MINUTES away.
  if (now < doseOpensAt(d.dueAt)) return fail(409, 'DOSE_NOT_DUE');
  if (b.action === 'TAKEN') {
    d.status =
      overdueOf(d, now) && now - new Date(d.dueAt).getTime() > 30 * MIN ? 'TAKEN_LATE' : 'TAKEN';
    d.takenAt = new Date(now).toISOString();
    for (const a of w.alerts) if (a.doseId === id) a.acknowledged = true;
  } else if (b.action === 'SNOOZE') {
    d.status = 'SNOOZED';
    d.dueAt = new Date(now + (b.snoozeMinutes ?? 15) * MIN).toISOString().replace('Z', '+00:00');
    const p = dhakaParts(d.dueAt);
    d.dueAt = isoDhaka(
      dhakaDateKey(d.dueAt),
      `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
    );
  } else {
    d.status = 'SKIPPED';
  }
  const profile = w.profiles.find((p) => p.id === d.profileId);
  if (
    profile &&
    w.doses.every(
      (x) => x.held || x.profileId !== profile.id || !(x.isCritical && overdueOf(x, now)),
    )
  )
    profile.status = 'OK';
  return ok({
    success: true,
    doseId: id,
    newStatus: d.status,
    updatedAdherenceRate: adherence(w, d.profileId, now),
  });
});

route('POST', '/doses/:id/acknowledge', true, (_req, [id], w) => {
  const a = w.alerts.find((x) => x.doseId === id);
  if (a) {
    a.acknowledged = true;
    a.acknowledgedAt = new Date().toISOString();
  }
  return ok({ success: true });
});

route('GET', '/alerts', true, (_req, _p, w) =>
  ok({ alerts: [...w.alerts].sort((a, b) => newest(a.createdAt, b.createdAt)) }),
);

// ---- symptoms and summaries
route('POST', '/symptoms/journal', true, async (req, _p, w) => {
  const b = bodyOf<{
    profileId: string;
    inputText: string;
    channel: 'TEXT' | 'VOICE';
    sessionId?: string;
    skip?: boolean;
  }>(req);
  const flag = checkRedFlag(b.inputText ?? '');
  if (flag.isRedFlag) {
    return ok({
      isRedFlag: true,
      alertMessage: EMERGENCY_MESSAGE,
      emergencyDial: 'tel:999',
      collectedSlots: { symptom: b.inputText, severity: 'CRITICAL' },
      doctorSummaryReady: false,
    });
  }
  await sleep(700);
  // The real server has the AI choose each question for the complaint; the mock uses the same
  // complaint-aware question bank the server falls back to.
  const sid = b.sessionId ?? nid('jrn');
  const j = w.journals.get(sid) ?? {
    profileId: b.profileId,
    first: b.inputText,
    questions: fallbackJournalQuestions(b.inputText),
    answers: [],
  };
  if (b.sessionId) j.answers.push(b.skip ? null : b.inputText.trim() || null);
  w.journals.set(sid, j);
  const idx = j.answers.length;
  if (idx < j.questions.length) {
    return ok({
      isRedFlag: false,
      doctorSummaryReady: false,
      sessionId: sid,
      nextQuestion: j.questions[idx]!.question,
      questionIndex: idx + 1,
      questionTotal: j.questions.length,
      collectedSlots: { symptom: j.first },
    });
  }
  const todayMeds = currentMedicines(w, b.profileId);
  const bySlot = (slot: PlannedQuestion['slot']) =>
    j.questions
      .map((q, i) => (q.slot === slot ? j.answers[i] : null))
      .filter((a): a is string => !!a)
      .join('; ') || undefined;
  const meds = bySlot('currentMedicines');
  const summary: DoctorSummary = {
    id: nid('sum'),
    symptoms: j.first,
    onset: bySlot('onset'),
    duration: bySlot('duration'),
    severity: bySlot('severity'),
    triggers: bySlot('triggers'),
    associated: bySlot('associated'),
    currentMedicines: meds ? [meds] : todayMeds,
    recentPrescriptions: ['Seclo 20mg, Napa Extra (১৪ নভেম্বর)'],
    createdAt: new Date().toISOString(),
    qa: j.questions.map((q, i) => ({ question: q.question, answer: j.answers[i] ?? null })),
    loggedAt: new Date().toISOString(),
    medicinesThen: medicinesAt(w, b.profileId, Date.now()),
  };
  // Which doctor to see, by the server's keyword fallback. Mock journals reset on reload, so there
  // are never earlier days to weigh; the stored summary leaves the advice out, as the doctor's does.
  const care: CareAdvice = {
    urgency: 'WATCH',
    department: departmentFromText(j.first),
    symptomDays: 1,
    windowDays: CARE_HISTORY_DAYS,
    source: 'RULES',
  };
  w.summaries.set(summary.id ?? sid, summary);
  return ok({
    isRedFlag: false,
    doctorSummaryReady: true,
    sessionId: sid,
    nextQuestion: null,
    summary: { ...summary, care },
    collectedSlots: { symptom: j.first },
  });
});

route('POST', '/summaries/doctor', true, (req, _p, w) => {
  const b = bodyOf<{ profileId: string; summaryId?: string; days?: 7 | 30 }>(req);
  if (b.days) {
    const since = Date.now() - b.days * 86_400_000;
    const entries = [...w.summaries.values()]
      .filter((s) => s.createdAt && Date.parse(s.createdAt) >= since)
      .map((s) => ({
        loggedAt: s.createdAt!,
        symptoms: s.symptoms,
        onset: s.onset,
        duration: s.duration,
        severity: s.severity,
        triggers: s.triggers,
        associated: s.associated,
        redFlag: false,
        medicines: s.medicinesThen,
      }));
    if (entries.length && w.tier === 'FREE') {
      if (w.summaryCredits <= 0) return fail(402, 'PAYMENT_REQUIRED', 'DOCTOR_SUMMARY');
      w.summaryCredits -= 1;
    }
    const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    return ok({
      summary: {
        id: `dsm_${b.days}d`,
        symptoms:
          [...new Set(entries.map((e) => e.symptoms))].join(', ') || 'এই সময়ে কোনো লক্ষণ লেখা হয়নি',
        currentMedicines: currentMedicines(w, b.profileId),
        recentPrescriptions: ['Seclo 20mg, Napa Extra (১৪ নভেম্বর)'],
        createdAt: new Date().toISOString(),
        period: { from: day(since + 86_400_000), to: day(Date.now()), days: b.days },
        entries,
      },
    });
  }
  if (w.tier === 'FREE') {
    if (w.summaryCredits <= 0) return fail(402, 'PAYMENT_REQUIRED', 'DOCTOR_SUMMARY');
  }
  const summary = (b.summaryId ? w.summaries.get(b.summaryId) : undefined) ??
    [...w.summaries.values()].pop() ?? {
      symptoms: 'কোনো সাম্প্রতিক লক্ষণ নেই',
      currentMedicines: currentMedicines(w, b.profileId),
      recentPrescriptions: ['Seclo 20mg, Napa Extra (১৪ নভেম্বর)'],
      createdAt: new Date().toISOString(),
    };
  if (w.tier === 'FREE') w.summaryCredits -= 1;
  return ok({ summary });
});

// ---- voice
let transcribeSeq = 0;
route('POST', '/voice/transcribe', true, async () => {
  await sleep(900);
  const samples = ['পরের ওষুধ কখন?', 'আজ কোন ওষুধ বাকি?'];
  return ok({ transcript: samples[transcribeSeq++ % samples.length] });
});
// No Google key in mock mode, like a server without GOOGLE_TTS_API_KEY: the app says so instead.
route('POST', '/speech/synthesize', true, async () => fail(503, 'SERVICE_TROUBLE'));
route('POST', '/voice/query', true, async (req, _p, w) => {
  const { profileId, text } = bodyOf<{ profileId: string; text: string }>(req);
  await sleep(700);
  const now = Date.now();
  const mine = w.doses.filter(
    (d) => !d.held && d.profileId === profileId && dhakaDateKey(d.dueAt) === dhakaDateKey(now),
  );
  // The phone's own schedule answer: Bangla and English questions, in the app's language.
  return ok({ answerText: answerScheduleQuestion(mine, text, now) });
});

// ---- billing
const settleSub = (w: World) => {
  if (w.sub.status === 'PENDING' && w.sub.pendingSince && Date.now() - w.sub.pendingSince > 4000) {
    w.sub = { status: 'ACTIVE' };
    w.tier = 'PREMIUM';
  }
};
const subBody = (w: World) => ({
  status: w.sub.status,
  plan: w.role === 'PHARMACY_OWNER' ? 'PHARMACY' : 'FAMILY_CIRCLE',
  amount: '30.00',
  currency: 'BDT',
  lastConfirmedAt: w.sub.status === 'ACTIVE' ? new Date().toISOString() : null,
});

route('GET', '/billing/subscription/status', true, (_r, _p, w) => {
  settleSub(w);
  return ok(subBody(w));
});
// Subscribing follows Applink's OTP API: the number is typed here (accounts sign in by email), a
// code is texted to it, and verifying it binds the number and activates. One account per number.
const localNumber = (m: unknown) => {
  const s = typeof m === 'string' ? m.replace(/[\s\-()+]/g, '') : '';
  return s.startsWith('880') ? s.slice(2) : s;
};
function premiumNumberProblem(w: World, msisdn: string): MockRes | null {
  const bad = numberProblem(msisdn);
  if (bad) return bad;
  if (w.msisdn && w.msisdn !== msisdn) return fail(409, 'PHONE_MISMATCH');
  for (const other of worlds.values()) {
    if (other !== w && other.msisdn === msisdn) return fail(409, 'PHONE_IN_USE');
  }
  return null;
}
route('POST', '/billing/subscription/otp/request', true, async (req, _p, w) => {
  const b = bodyOf<{ consentAccepted: boolean; msisdn?: string }>(req);
  if (!b.consentAccepted) return fail(400, 'CONSENT_REQUIRED');
  const msisdn = localNumber(b.msisdn);
  const bad = premiumNumberProblem(w, msisdn);
  if (bad) return bad;
  await sleep(300);
  w.subOtpTo = msisdn;
  return ok({
    success: true,
    maskedPhone: `${msisdn.slice(0, 3)}****${msisdn.slice(-4)}`,
    expiresInSeconds: 300,
  });
});
route('POST', '/billing/subscription/otp/verify', true, async (req, _p, w) => {
  const b = bodyOf<{ otp: string; msisdn?: string }>(req);
  const msisdn = localNumber(b.msisdn);
  if (!w.subOtpTo || w.subOtpTo !== msisdn) return fail(410, 'OTP_EXPIRED');
  if (b.otp !== OTP) return fail(401, 'OTP_WRONG');
  const bad = premiumNumberProblem(w, msisdn);
  if (bad) return bad;
  await sleep(500);
  w.subOtpTo = null;
  w.msisdn = msisdn;
  // Premium only unlocks from the server's own record, after the carrier confirms (design.md 6.12).
  w.sub = { status: 'PENDING', pendingSince: Date.now() };
  return ok(subBody(w));
});
route('POST', '/billing/subscription/unsubscribe', true, async (_r, _p, w) => {
  await sleep(400);
  w.sub = { status: 'CANCELLED' };
  w.tier = 'FREE';
  return ok(subBody(w));
});
route('POST', '/billing/caas/initiate', true, async (req, _p, w) => {
  const b = bodyOf<{ purpose: string; msisdn?: string }>(req);
  if (!Object.hasOwn(CAAS_PRICES, b.purpose)) return fail(422, 'INVALID_INPUT');
  const purpose = b.purpose as keyof typeof CAAS_PRICES;
  // CaaS is open to non-subscribers: an account with no number names the phone to charge.
  if (!w.msisdn) {
    if (!b.msisdn) return fail(422, 'PHONE_REQUIRED');
    const bad = numberProblem(b.msisdn);
    if (bad) return bad;
  }
  await sleep(500);
  const id = nid('chg');
  w.charges.set(id, { purpose: b.purpose, status: 'OTP_SENT', attempts: 0 });
  return ok({
    chargeId: id,
    amount: CAAS_PRICES[purpose],
    currency: 'BDT',
    status: 'OTP_SENT',
  });
});
const grant = (w: World, purpose: string) => {
  if (purpose === 'SCAN') w.scanCredits += 1;
  if (purpose === 'DOCTOR_SUMMARY') w.summaryCredits += 1;
};
route('POST', '/billing/caas/verify', true, async (req, _p, w) => {
  const b = bodyOf<{ chargeId: string; otp: string }>(req);
  const c = w.charges.get(b.chargeId);
  if (!c) return fail(404, 'NOT_FOUND');
  await sleep(500);
  if (b.otp === '000000') {
    c.status = 'INSUFFICIENT_BALANCE';
    return ok({ chargeId: b.chargeId, status: 'INSUFFICIENT_BALANCE' });
  }
  if (b.otp !== OTP) {
    c.attempts += 1;
    return ok({ chargeId: b.chargeId, status: 'OTP_SENT', code: 'OTP_WRONG' });
  }
  c.status = 'PENDING'; // P1003: nothing is granted until the charging notification arrives
  c.verifiedAt = Date.now();
  return ok({ chargeId: b.chargeId, status: 'PENDING' });
});
route('GET', '/billing/caas/:id', true, (_r, [id], w) => {
  const c = w.charges.get(id ?? '');
  if (!c) return fail(404, 'NOT_FOUND');
  if (c.status === 'PENDING' && c.verifiedAt && Date.now() - c.verifiedAt > 2500) {
    c.status = 'SETTLED';
    grant(w, c.purpose);
  }
  return ok({ chargeId: id, status: c.status });
});
route('GET', '/billing/entitlements', true, (_r, _p, w) => {
  settleSub(w);
  return ok({
    tier: w.tier,
    scans: {
      used: w.scans,
      limit: PLAN_ALLOWANCES[w.tier === 'PREMIUM' ? 'premium' : 'free'].scans,
    },
    sms: { used: 18, limit: PLAN_ALLOWANCES[w.tier === 'PREMIUM' ? 'premium' : 'free'].sms },
    doctorSummaryCredits: w.summaryCredits,
    features:
      w.tier === 'PREMIUM'
        ? ['CAREGIVER_ALERTS', 'INSIGHTS', 'DOCTOR_SUMMARY', 'UNLIMITED_VAULT']
        : [],
    plans: PLAN_ALLOWANCES,
    prices: CAAS_PRICES,
  });
});

// ---- reports
route('GET', '/reports', true, () =>
  ok({ reports: REPORTS.map(({ values: _v, ...r }) => r).sort((a, b) => newest(a.date, b.date)) }),
);
route('GET', '/reports/:id', true, (_r, [id]) => {
  const r = REPORTS.find((x) => x.id === id);
  return r ? ok(r) : fail(404, 'NOT_FOUND');
});
route('POST', '/reports/upload-and-parse', true, async () => {
  await sleep(1800);
  const r = REPORTS[0];
  return r ? ok({ ...r, id: nid('rep'), date: dhakaDateKey(Date.now()) }) : fail(500, 'MOCK_EMPTY');
});

// ---- drugs
function nameMatches(d: (typeof DRUGS)[number], q: string): boolean {
  const s = q.toLowerCase().trim();
  if (!s) return false;
  const bn = [d.nameBn, ...(BN_ALIASES[d.id] ?? [])];
  return (
    d.nameEn.toLowerCase().includes(s) ||
    d.generic.toLowerCase().includes(s) ||
    bn.some((x) => x.includes(q.trim()) || q.trim().includes(x))
  );
}
// ---- place search (map picker): a few Dhaka places instead of Google ----
const MOCK_PLACES = [
  {
    placeId: 'mock-dhanmondi-27',
    en: 'Dhanmondi 27',
    bn: 'ধানমন্ডি ২৭',
    lat: 23.7562,
    lng: 90.3735,
  },
  { placeId: 'mock-mirpur-10', en: 'Mirpur 10', bn: 'মিরপুর ১০', lat: 23.8069, lng: 90.3687 },
  { placeId: 'mock-gulshan-1', en: 'Gulshan 1', bn: 'গুলশান ১', lat: 23.7806, lng: 90.4163 },
  {
    placeId: 'mock-uttara-sector-7',
    en: 'Uttara Sector 7',
    bn: 'উত্তরা সেক্টর ৭',
    lat: 23.8687,
    lng: 90.3994,
  },
  { placeId: 'mock-mohammadpur', en: 'Mohammadpur', bn: 'মোহাম্মদপুর', lat: 23.7662, lng: 90.3589 },
  { placeId: 'mock-farmgate', en: 'Farmgate', bn: 'ফার্মগেট', lat: 23.7577, lng: 90.3899 },
];
route('POST', '/places/autocomplete', true, async (req) => {
  await sleep(250);
  const q = String(bodyOf<{ q?: string }>(req).q ?? '')
    .trim()
    .toLowerCase();
  if (q.length < 2) return fail(400, 'INVALID_INPUT');
  const suggestions = MOCK_PLACES.filter(
    (p) => p.en.toLowerCase().includes(q) || p.bn.includes(q),
  ).map((p) => ({ placeId: p.placeId, main: p.bn, secondary: 'ঢাকা' }));
  return ok({ suggestions });
});
route('POST', '/places/location', true, async (req) => {
  await sleep(200);
  const p = MOCK_PLACES.find((x) => x.placeId === bodyOf<{ placeId?: string }>(req).placeId);
  return p ? ok({ lat: p.lat, lng: p.lng }) : fail(404, 'NOT_FOUND');
});

route('GET', '/drugs/search', true, (req) => {
  const q = String(req.query.q ?? '');
  return ok({ results: DRUGS.filter((d) => nameMatches(d, q)).slice(0, 12) });
});
route('GET', '/drugs/generics', true, (req) => {
  const brand = String(req.query.brand ?? '');
  const original = DRUGS.find((d) => nameMatches(d, brand));
  if (!original) return fail(404, 'NOT_FOUND');
  const alternatives = DRUGS.filter(
    (d) =>
      d.id !== original.id &&
      d.generic === original.generic &&
      d.strength === original.strength &&
      d.form === original.form,
  ).map((d) => ({
    ...d,
    savingPercent:
      d.indicativePrice < original.indicativePrice
        ? Math.round(
            ((original.indicativePrice - d.indicativePrice) / original.indicativePrice) * 100,
          )
        : null,
  }));
  return ok({
    original,
    alternatives,
    note: 'ওষুধ পরিবর্তনের পূর্বে অবশ্যই আপনার ডাক্তার বা ফার্মাসিস্টের পরামর্শ গ্রহণ করুন।',
  });
});

// ---- pharmacies
const DHAKA_CENTER = { lat: 23.7461, lng: 90.3742 };
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Only stores of Pharmacy accounts made in this session are listed (no demo pharmacies). The mock
// always searches from Dhanmondi, where a new store's pin starts.
route('GET', '/pharmacies', true, (req) => {
  const area = String(req.query.area ?? '')
    .trim()
    .toLowerCase();
  const drugId = req.query.drugId as string | undefined;
  const radius = Number(req.query.radiusKm ?? 3);
  let list = orderStores().map((st) => ({ st, d: km(DHAKA_CENTER, st) }));
  if (area) {
    list = list.filter(
      ({ st }) => st.address.toLowerCase().includes(area) || st.name.toLowerCase().includes(area),
    );
  } else list = list.filter(({ d }) => d <= radius);
  if (drugId) {
    // Only stores that have it; the others' owners still see the lost demand.
    for (const { st } of list) if (st.inStock(drugId) !== true) bumpMissed(st.world, drugId);
    list = list.filter(({ st }) => st.inStock(drugId) === true);
  }
  list.sort((a, b) => Number(b.st.isPartner) - Number(a.st.isPartner) || a.d - b.d);
  return ok({
    pharmacies: list.map(({ st, d }) => {
      const stock = drugId ? st.world.stock.get(drugId) : undefined;
      bumpStat(st.world, '', false);
      if (drugId) bumpStat(st.world, drugId, stock?.status !== 'IN_STOCK');
      return {
        id: st.id,
        name: st.name,
        address: st.address,
        distanceKm: area ? null : Math.round(d * 10) / 10,
        phone: st.phone,
        isPartner: st.isPartner,
        stockStatus: stock?.status,
        stockUpdatedAt: stock?.updatedAt,
      };
    }),
  });
});

route('GET', '/pharmacies/me', true, (_r, _p, w) => {
  settleSub(w);
  const profile = {
    ...w.pharmacyProfile,
    isPartner: w.sub.status === 'ACTIVE',
    priorityListing: w.sub.status === 'ACTIVE',
  };
  return ok({
    profile,
    stock: DRUGS.filter((d) => w.stock.has(d.id)).map((d) => ({
      drugId: d.id,
      nameEn: d.nameEn,
      nameBn: d.nameBn,
      strength: d.strength,
      status: w.stock.get(d.id)?.status ?? 'OUT_OF_STOCK',
      updatedAt: w.stock.get(d.id)?.updatedAt,
    })),
  });
});
route('PUT', '/pharmacies/me/stock/:id', true, (req, [id], w) => {
  const { status } = bodyOf<{ status: StockStatus }>(req);
  const drugId = decodeURIComponent(id ?? '');
  w.stock.set(drugId, { status, updatedAt: new Date().toISOString() });
  return ok({ success: true });
});

// Many medicines at once. A small stand-in for the server's catalogue check (packages/ai
// stock-line.ts): one medicine with this name and strength is VERIFIED, a similar start is CHECK.
const squeeze = (s: string) =>
  toLatinDigits(s.toLowerCase()).replace(/[^a-z0-9\u0980-\u09FF]/g, '');
function mockStockMatch(input: string, status: StockStatus = 'IN_STOCK'): StockMatch {
  const line = squeeze(input);
  const found = DRUGS.filter((d) => {
    const strength = squeeze(d.strength).replace(/mg$/, '');
    return [d.nameEn, d.nameBn].some((name) => {
      const brand = squeeze(name).replace(/\d+$/, '');
      const rest = line.slice(brand.length);
      return !!brand && line.startsWith(brand) && /^\d/.test(rest) && rest.startsWith(strength);
    });
  });
  if (found.length === 1) {
    return { input, status, result: 'VERIFIED', drug: found[0]!, suggestions: [] };
  }
  const near = found.length
    ? found
    : DRUGS.filter((d) => line.length >= 3 && squeeze(d.nameEn).startsWith(line.slice(0, 3)));
  return {
    input,
    status,
    result: near.length ? 'CHECK' : 'NOT_FOUND',
    drug: null,
    suggestions: near.slice(0, 5),
  };
}
route('POST', '/pharmacies/me/stock/import', true, async (req, _p, w) => {
  if (w.role !== 'PHARMACY_OWNER') return fail(403, 'FORBIDDEN');
  const text = req.upload ? await (await fetch(req.upload.file.uri)).text() : '';
  // The mock reads plain CSV (name, strength, quantity); only the real server opens .xlsx files.
  if (text.startsWith('PK')) return fail(400, 'INVALID_INPUT', 'SPREADSHEET_TYPE');
  const matches = text
    .split(/\r?\n/)
    .map((l) => l.split(',').map((c) => c.trim()))
    .filter((cells) => cells[0] && !/^(medicine|name|product)/i.test(cells[0]))
    .map(([name, strength = '', qty]) =>
      mockStockMatch(`${name} ${strength}`.trim(), qty === '0' ? 'OUT_OF_STOCK' : 'IN_STOCK'),
    );
  if (!matches.length) return fail(400, 'INVALID_INPUT', 'FILE_NO_MEDICINES');
  return ok({ matches, truncated: false });
});
route('POST', '/pharmacies/me/stock/scan', true, async (_req, _p, w) => {
  if (w.role !== 'PHARMACY_OWNER') return fail(403, 'FORBIDDEN');
  await sleep(1200);
  const lines = ['Seclo 20mg Cap', 'Losectil 20mg Cap', 'Napa 300mg Tab', 'Zzqxv 10mg'];
  return ok({ matches: lines.map((l) => mockStockMatch(l)), truncated: false });
});
route('PUT', '/pharmacies/me/stock', true, (req, _p, w) => {
  if (w.role !== 'PHARMACY_OWNER') return fail(403, 'FORBIDDEN');
  const { items = [] } = bodyOf<{ items?: { drugId: string; status: StockStatus }[] }>(req);
  if (!items.length) return fail(400, 'INVALID_INPUT');
  if (items.some((i) => !DRUGS.some((d) => d.id === i.drugId))) return fail(404, 'NOT_FOUND');
  const updatedAt = new Date().toISOString();
  for (const i of items) w.stock.set(i.drugId, { status: i.status, updatedAt });
  return ok({ saved: new Set(items.map((i) => i.drugId)).size });
});
route('PUT', '/pharmacies/me/profile', true, (req, _p, w) => {
  const b = bodyOf<StoreProfile>(req);
  const phone = toLatinDigits(b.phone ?? '').replace(/[\s-]/g, '');
  if (phone && !/^(\+?88)?0\d{8,10}$/.test(phone)) return fail(400, 'INVALID_INPUT', 'PHONE');
  w.pharmacyProfile = { ...w.pharmacyProfile, ...b };
  return ok({ success: true });
});

// ---- the store's medicine orders (Pharmacy account)
const storeOrder = (w: World, id: string | undefined) => {
  sweepOrders(w);
  return w.orders.find((o) => o.id === id) ?? null;
};
const moved = (o: MockOrder, from: OrderStatus[]) => !from.includes(o.status);

route('GET', '/pharmacies/me/dashboard', true, (req, _p, w) => {
  if (w.role !== 'PHARMACY_OWNER') return fail(403, 'FORBIDDEN');
  const days = Number(req.query.days ?? 7);
  if (days !== 7 && days !== 30) return fail(400, 'INVALID_INPUT');
  sweepOrders(w);
  settleSub(w);
  const now = Date.now();
  const dayKeys = Array.from({ length: days }, (_, i) =>
    dhakaDateKey(now - (days - 1 - i) * 24 * 60 * MIN),
  );
  const first = dayKeys[0] ?? '';
  const inRange = w.orders.filter((o) => dhakaDateKey(o.createdAt) >= first);
  const DONE = ['DELIVERED', 'COLLECTED'];
  const done = inRange.filter((o) => DONE.includes(o.status));
  const answered = inRange.filter((o) => o.respondedAt);
  const accepted = answered.filter((o) => o.status !== 'DECLINED');
  const decided = inRange.filter((o) => o.status !== 'REQUESTED');
  const replies = answered.map(
    (o) => (new Date(o.respondedAt!).getTime() - new Date(o.createdAt).getTime()) / MIN,
  );
  const perCustomer = new Map<string, number>();
  for (const o of done) {
    const key = o.customerKey ?? o.id;
    perCustomer.set(key, (perCustomer.get(key) ?? 0) + 1);
  }
  const top = new Map<string, { i: MockOrder['items'][number]; qty: number; orders: number }>();
  for (const o of done) {
    for (const i of o.items) {
      if (i.available === false) continue;
      const cur = top.get(i.drugId) ?? { i, qty: 0, orders: 0 };
      top.set(i.drugId, { i, qty: cur.qty + i.qty, orders: cur.orders + 1 });
    }
  }
  const partner = w.sub.status === 'ACTIVE';
  let missedDemand = null;
  if (partner) {
    const lost = new Map<string, number>();
    for (const [key, v] of w.stats) {
      const [day, drugId] = key.split('|');
      if (drugId && (day ?? '') >= first && v.missed)
        lost.set(drugId, (lost.get(drugId) ?? 0) + v.missed);
    }
    for (const o of inRange) {
      for (const i of o.items)
        if (i.available === false) lost.set(i.drugId, (lost.get(i.drugId) ?? 0) + 1);
    }
    missedDemand = [...lost.entries()]
      .sort((a, b) => b[1] - a[1])
      .flatMap(([drugId, times]) => {
        const d = DRUGS.find((x) => x.id === drugId);
        return d
          ? [{ drugId, nameEn: d.nameEn, nameBn: d.nameBn, strength: d.strength, times }]
          : [];
      })
      .slice(0, 5);
  }
  return ok({
    days,
    partner,
    waiting: w.orders.filter((o) => o.status === 'REQUESTED').length,
    inProgress: w.orders.filter((o) => OPEN_ORDER.includes(o.status) && o.status !== 'REQUESTED')
      .length,
    shown: [...w.stats.entries()]
      .filter(([key]) => key.endsWith('|') && key.slice(0, 10) >= first)
      .reduce((n, [, v]) => n + v.shown, 0),
    received: inRange.length,
    completed: done.length,
    missed: inRange.filter((o) => o.status === 'EXPIRED' && !o.respondedAt).length,
    declined: inRange.filter((o) => o.status === 'DECLINED').length,
    acceptanceRate: decided.length ? Math.round((accepted.length / decided.length) * 100) : null,
    avgResponseMinutes: replies.length
      ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length)
      : null,
    sales: money(done.reduce((n, o) => n + o.total, 0)),
    deliveryEarned: money(done.reduce((n, o) => n + o.deliveryFee, 0)),
    customers: perCustomer.size,
    repeatCustomers: [...perCustomer.values()].filter((n) => n > 1).length,
    daily: dayKeys.map((date) => {
      const onDay = inRange.filter((o) => dhakaDateKey(o.createdAt) === date);
      return {
        date,
        received: onDay.length,
        completed: onDay.filter((o) => DONE.includes(o.status)).length,
      };
    }),
    topMedicines: [...top.values()]
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)
      .map(({ i, qty, orders }) => ({
        drugId: i.drugId,
        nameEn: i.nameEn,
        nameBn: i.nameBn,
        strength: i.strength,
        qty,
        orders,
      })),
    missedDemand,
  });
});

route('GET', '/pharmacies/me/orders', true, (_r, _p, w) => {
  if (w.role !== 'PHARMACY_OWNER') return fail(403, 'FORBIDDEN');
  sweepOrders(w);
  return ok({
    orders: [...w.orders].sort((a, b) => newest(a.createdAt, b.createdAt)).map(orderView),
  });
});
route('GET', '/pharmacies/me/orders/:id', true, (_r, [id], w) => {
  const o = storeOrder(w, id);
  return o ? ok(orderView(o)) : fail(404, 'NOT_FOUND');
});
route('POST', '/pharmacies/me/orders/:id/respond', true, (req, [id], w) => {
  const o = storeOrder(w, id);
  if (!o) return fail(404, 'NOT_FOUND');
  if (moved(o, ['REQUESTED'])) return fail(409, 'ORDER_STATE');
  const answer = bodyOf<{ items: { drugId: string; available: boolean }[] }>(req).items ?? [];
  if (answer.length !== o.items.length) return fail(400, 'INVALID_INPUT', 'ITEMS');
  const now = new Date().toISOString();
  for (const i of o.items) {
    const a = answer.find((x) => x.drugId === i.drugId);
    if (!a) return fail(400, 'INVALID_INPUT', 'ITEMS');
    i.available = a.available;
    // The answer is also the store's stock.
    w.stock.set(i.drugId, { status: a.available ? 'IN_STOCK' : 'OUT_OF_STOCK', updatedAt: now });
  }
  const have = o.items.filter((i) => i.available);
  o.itemsTotal = money(have.reduce((sum, i) => sum + i.lineTotal, 0));
  o.total = money(o.itemsTotal + o.deliveryFee);
  o.respondedAt = now;
  if (have.length === 0) {
    Object.assign(o, {
      status: 'DECLINED',
      closeReason: 'OUT_OF_STOCK',
      closedAt: now,
      expiresAt: null,
    });
  } else if (have.length === o.items.length) {
    Object.assign(o, { status: 'ACCEPTED', expiresAt: null });
  } else {
    // The demo customer agrees a moment later, as a real one would in the app.
    Object.assign(o, {
      status: 'AWAITING_CUSTOMER',
      expiresAt: new Date(Date.now() + 2 * 60 * MIN).toISOString(),
    });
    setTimeout(() => {
      if (o.status === 'AWAITING_CUSTOMER')
        Object.assign(o, { status: 'ACCEPTED', expiresAt: null });
    }, 8000);
  }
  return ok(orderView(o));
});
route('POST', '/pharmacies/me/orders/:id/decline', true, (req, [id], w) => {
  const o = storeOrder(w, id);
  if (!o) return fail(404, 'NOT_FOUND');
  if (moved(o, ['REQUESTED', 'AWAITING_CUSTOMER', 'ACCEPTED'])) return fail(409, 'ORDER_STATE');
  const now = new Date().toISOString();
  Object.assign(o, {
    status: 'DECLINED',
    closeReason: bodyOf<{ reason: string }>(req).reason ?? 'OTHER',
    closedAt: now,
    respondedAt: o.respondedAt ?? now,
    expiresAt: null,
  });
  return ok(orderView(o));
});
route('POST', '/pharmacies/me/orders/:id/dispatch', true, (_r, [id], w) => {
  const o = storeOrder(w, id);
  if (!o) return fail(404, 'NOT_FOUND');
  if (moved(o, ['ACCEPTED'])) return fail(409, 'ORDER_STATE');
  o.status = o.fulfilment === 'DELIVERY' ? 'OUT_FOR_DELIVERY' : 'READY_FOR_PICKUP';
  o.dispatchedAt = new Date().toISOString();
  o.expiresAt = new Date(Date.now() + 48 * 60 * MIN).toISOString();
  return ok(orderView(o));
});
/** Mirrors the server: 5 wrong codes pause code entry for 15 minutes, then it starts over. */
const codeLocks = new Map<string, number>();
route('POST', '/pharmacies/me/orders/:id/complete', true, (req, [id], w) => {
  const o = storeOrder(w, id);
  if (!o) return fail(404, 'NOT_FOUND');
  if (moved(o, ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'])) return fail(409, 'ORDER_STATE');
  const now = Date.now();
  if (o.codeAttempts >= 5) {
    const until = codeLocks.get(o.id) ?? 0;
    if (until > now) {
      return {
        status: 429,
        json: {
          success: false,
          error: {
            code: 'RATE_LIMITED',
            details: { retryAfterMinutes: Math.ceil((until - now) / MIN) },
          },
        },
      };
    }
    o.codeAttempts = 0;
    codeLocks.delete(o.id);
  }
  if (bodyOf<{ code: string }>(req).code !== o.handoverCode) {
    o.codeAttempts++;
    const attemptsLeft = 5 - o.codeAttempts;
    if (attemptsLeft === 0) codeLocks.set(o.id, now + 15 * MIN);
    return {
      status: 400,
      json: {
        success: false,
        error: {
          code: 'INVALID_CODE',
          details: { attemptsLeft, ...(attemptsLeft === 0 ? { retryAfterMinutes: 15 } : {}) },
        },
      },
    };
  }
  o.status = o.fulfilment === 'DELIVERY' ? 'DELIVERED' : 'COLLECTED';
  o.closedAt = new Date().toISOString();
  o.expiresAt = null;
  return ok(orderView(o));
});
route('POST', '/pharmacies/me/orders/:id/fail', true, (req, [id], w) => {
  const o = storeOrder(w, id);
  if (!o) return fail(404, 'NOT_FOUND');
  if (moved(o, ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'])) return fail(409, 'ORDER_STATE');
  Object.assign(o, {
    status: 'FAILED',
    closeReason: bodyOf<{ reason: string }>(req).reason ?? 'OTHER',
    closedAt: new Date().toISOString(),
    expiresAt: null,
  });
  return ok(orderView(o));
});

// ---- the customer's medicine orders (family account)
type StoreRef = {
  id: string;
  name: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  isPartner: boolean;
  inStock: (drugId: string) => boolean | null;
  /** The Pharmacy account that owns the store: it receives the orders. */
  world: World;
};

/** Every store that can take orders: the Pharmacy accounts made in this session. */
function orderStores(): StoreRef[] {
  return [...worlds.values()]
    .filter((w) => w.role === 'PHARMACY_OWNER' && w.pharmacyProfile.lat != null)
    .map((w) => ({
      id: `phm_${w.userId}`,
      name: w.pharmacyProfile.name,
      address: w.pharmacyProfile.address,
      phone: w.pharmacyProfile.phone,
      lat: w.pharmacyProfile.lat as number,
      lng: w.pharmacyProfile.lng as number,
      isPartner: w.sub.status === 'ACTIVE',
      inStock: (drugId: string) => {
        const st = w.stock.get(drugId);
        return st ? st.status === 'IN_STOCK' : null;
      },
      world: w,
    }));
}

/** For the store's dashboard: shown, and shown for a medicine it did not have in stock. */
function bumpStat(w: World, drugId: string, missed: boolean) {
  const key = `${dhakaDateKey(Date.now())}|${drugId}`;
  const cur = w.stats.get(key) ?? { shown: 0, missed: 0 };
  w.stats.set(key, { shown: cur.shown + 1, missed: cur.missed + (missed ? 1 : 0) });
}

/** A medicine the store lacked, when that kept it off the list. */
function bumpMissed(w: World, drugId: string) {
  const key = `${dhakaDateKey(Date.now())}|${drugId}`;
  const cur = w.stats.get(key) ?? { shown: 0, missed: 0 };
  w.stats.set(key, { ...cur, missed: cur.missed + 1 });
}

/** The mock always puts the customer in Dhanmondi, so the demo stores are in reach. */
const MOCK_HOME = DHAKA_CENTER;
const feeFor = (d: number) => 30 + 10 * Math.max(1, Math.ceil(d - 1e-9));

/** What the customer sees: no pharmacy-only fields, and the code only while the order is open. */
function customerView({ order: o, pharmacy }: World['myOrders'][number]) {
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    fulfilment: o.fulfilment,
    items: o.items,
    itemsTotal: o.itemsTotal,
    deliveryFee: o.deliveryFee,
    total: o.total,
    distanceKm: o.distanceKm,
    address: o.address,
    note: o.note,
    closeReason: o.closeReason,
    createdAt: o.createdAt,
    expiresAt: o.expiresAt,
    respondedAt: o.respondedAt,
    dispatchedAt: o.dispatchedAt,
    closedAt: o.closedAt,
    pharmacy,
    handoverCode: OPEN_ORDER.includes(o.status) ? o.handoverCode : null,
  };
}

route('GET', '/orders/prescriptions', true, (_r, _p, w) => {
  if (w.role !== 'FAMILY_ADMIN') return fail(403, 'FORBIDDEN');
  return ok({
    prescriptions: w.prescriptions
      .map(({ id, profileName, confirmedAt, active, items }) => ({
        id,
        profileName,
        confirmedAt,
        active,
        items: items.map((i) => ({ brandName: i.brandName, strength: i.strength })),
      }))
      .sort((a, b) => newest(a.confirmedAt, b.confirmedAt)),
  });
});

route('POST', '/orders/quote', true, (req, _p, w) => {
  if (w.role !== 'FAMILY_ADMIN') return fail(403, 'FORBIDDEN');
  const b = bodyOf<{
    items: { drugId: string; qty: number }[];
    fulfilment: 'DELIVERY' | 'PICKUP';
    lat?: number;
    lng?: number;
  }>(req);
  if (b.fulfilment === 'DELIVERY' && (b.lat === undefined || b.lng === undefined)) {
    return fail(400, 'INVALID_INPUT', 'LOCATION');
  }
  const lines = orderLines(b.items ?? []);
  if (lines.length !== (b.items ?? []).length) return fail(404, 'NOT_FOUND');
  if (lines.some((l) => !(l.unitPrice > 0))) return fail(400, 'INVALID_INPUT', 'NO_PRICE');
  const itemsTotal = money(lines.reduce((sum, l) => sum + l.lineTotal, 0));
  const stores = orderStores()
    .map((s) => {
      const d = km(MOCK_HOME, s);
      const fee = b.fulfilment === 'DELIVERY' ? (d <= 5 ? feeFor(d) : null) : null;
      if (b.fulfilment === 'DELIVERY' ? fee === null : d > 10) return null;
      if (!lines.some((l) => s.inStock(l.drugId) === true)) {
        for (const l of lines) bumpMissed(s.world, l.drugId);
        return null;
      }
      return {
        pharmacyId: s.id,
        name: s.name,
        address: s.address,
        phone: s.phone,
        distanceKm: Math.round(d * 10) / 10,
        isPartner: s.isPartner,
        inStockCount: lines.filter((l) => s.inStock(l.drugId) === true).length,
        itemCount: lines.length,
        itemsTotal,
        deliveryFee: fee,
        total: money(itemsTotal + (fee ?? 0)),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null)
    .sort(
      (a, b2) =>
        b2.inStockCount - a.inStockCount ||
        Number(b2.isPartner) - Number(a.isPartner) ||
        (a.distanceKm ?? 0) - (b2.distanceKm ?? 0),
    )
    .slice(0, 20);
  for (const st of stores) {
    const ref = orderStores().find((x) => x.id === st.pharmacyId);
    if (!ref) continue;
    bumpStat(ref.world, '', false);
    for (const l of lines) bumpStat(ref.world, l.drugId, ref.inStock(l.drugId) !== true);
  }
  return ok({
    lines: lines.map(({ available: _a, ...l }) => l),
    itemsTotal,
    stores,
  });
});

route('POST', '/orders', true, (req, _p, w) => {
  if (w.role !== 'FAMILY_ADMIN') return fail(403, 'FORBIDDEN');
  const b = bodyOf<{
    pharmacyId: string;
    items: { drugId: string; qty: number }[];
    fulfilment: 'DELIVERY' | 'PICKUP';
    contactName: string;
    contactPhone: string;
    address?: string;
    lat?: number;
    lng?: number;
    note?: string;
    prescriptionId?: string;
  }>(req);
  const store = orderStores().find((s) => s.id === b.pharmacyId);
  if (!store) return fail(404, 'NOT_FOUND');
  if (w.myOrders.filter((e) => OPEN_ORDER.includes(e.order.status)).length >= 2) {
    return fail(409, 'LIMIT_REACHED', 'OPEN_ORDERS');
  }
  if (!/^(\+?88)?01[3-9]\d{8}$/.test(b.contactPhone ?? '') || !b.contactName?.trim()) {
    return fail(400, 'INVALID_INPUT');
  }
  const delivery = b.fulfilment === 'DELIVERY';
  if (delivery && (!b.address?.trim() || b.lat === undefined || b.lng === undefined)) {
    return fail(400, 'INVALID_INPUT', 'ADDRESS');
  }
  const d = km(MOCK_HOME, store);
  if (delivery && d > 5) return fail(400, 'INVALID_INPUT', 'TOO_FAR');
  if (!(b.items ?? []).some((i) => store.inStock(i.drugId) === true)) {
    return fail(400, 'INVALID_INPUT', 'NOT_IN_STOCK');
  }
  const items = orderLines(b.items ?? []);
  if (items.length === 0) return fail(400, 'INVALID_INPUT');
  const itemsTotal = money(items.reduce((sum, i) => sum + i.lineTotal, 0));
  const deliveryFee = delivery ? feeFor(d) : 0;
  const rx = b.prescriptionId ? w.prescriptions.find((p) => p.id === b.prescriptionId) : undefined;
  if (b.prescriptionId && !rx) return fail(404, 'NOT_FOUND');
  if (rx && !rx.active) return fail(400, 'INVALID_INPUT', 'PRESCRIPTION_OFF');
  const now = Date.now();
  const order: MockOrder = {
    id: nid('ord'),
    code: Array.from(
      { length: 6 },
      () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)],
    ).join(''),
    status: 'REQUESTED',
    fulfilment: b.fulfilment,
    items,
    itemsTotal,
    deliveryFee,
    total: money(itemsTotal + deliveryFee),
    distanceKm: Math.round(d * 10) / 10,
    address: delivery ? (b.address?.trim() ?? null) : null,
    note: b.note?.trim() || null,
    closeReason: null,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 30 * MIN).toISOString(),
    respondedAt: null,
    dispatchedAt: null,
    closedAt: null,
    contactName: b.contactName.trim(),
    contactPhone: b.contactPhone.replace(/^\+?88/, ''),
    lat: delivery ? (b.lat ?? null) : null,
    lng: delivery ? (b.lng ?? null) : null,
    prescription: rx
      ? rx.items.map((i) => ({
          brandName: i.brandName,
          strength: i.strength,
          pattern: i.pattern,
          durationDays: i.durationDays,
        }))
      : null,
    handoverCode: String(Math.floor(Math.random() * 10000)).padStart(4, '0'),
    codeAttempts: 0,
    customerKey: w.userId,
  };
  const entry = {
    order,
    pharmacy: { id: store.id, name: store.name, address: store.address, phone: store.phone },
  };
  w.myOrders.unshift(entry);
  store.world.orders.unshift(order);
  return ok(customerView(entry), 201);
});

const myOrder = (w: World, id: string | undefined) => {
  // The same expiry as the server's sweep, for orders a Pharmacy account never answered.
  const now = Date.now();
  for (const { order: o } of w.myOrders) {
    if (
      (o.status === 'REQUESTED' || o.status === 'AWAITING_CUSTOMER') &&
      o.expiresAt &&
      new Date(o.expiresAt).getTime() <= now
    ) {
      o.closeReason = o.status === 'REQUESTED' ? 'NO_RESPONSE' : 'NO_APPROVAL';
      o.status = 'EXPIRED';
      o.closedAt = new Date(now).toISOString();
      o.expiresAt = null;
    }
  }
  return w.myOrders.find((e) => e.order.id === id) ?? null;
};

route('GET', '/orders', true, (_r, _p, w) => {
  if (w.role !== 'FAMILY_ADMIN') return fail(403, 'FORBIDDEN');
  myOrder(w, undefined);
  return ok({ orders: w.myOrders.map(customerView) });
});
route('GET', '/orders/:id', true, (_r, [id], w) => {
  const e = myOrder(w, id);
  return e ? ok(customerView(e)) : fail(404, 'NOT_FOUND');
});
route('POST', '/orders/:id/approve', true, (_r, [id], w) => {
  const e = myOrder(w, id);
  if (!e) return fail(404, 'NOT_FOUND');
  if (e.order.status !== 'AWAITING_CUSTOMER') return fail(409, 'ORDER_STATE');
  Object.assign(e.order, { status: 'ACCEPTED', expiresAt: null });
  return ok(customerView(e));
});
route('POST', '/orders/:id/cancel', true, (_r, [id], w) => {
  const e = myOrder(w, id);
  if (!e) return fail(404, 'NOT_FOUND');
  if (!['REQUESTED', 'AWAITING_CUSTOMER', 'ACCEPTED'].includes(e.order.status)) {
    return fail(409, 'ORDER_STATE');
  }
  Object.assign(e.order, {
    status: 'CANCELLED',
    closeReason: 'CUSTOMER',
    closedAt: new Date().toISOString(),
    expiresAt: null,
  });
  return ok(customerView(e));
});

// ---- appointments (docs/domain-api.md): follow-up visits, reminded the day before
const appointments = new Map<
  string,
  { id: string; title: string; dueAt: string; reminderState: string }[]
>();
route('GET', '/profiles/:id/appointments', true, (_req, [id]) =>
  ok({ appointments: appointments.get(id ?? '') ?? [] }),
);
route('POST', '/profiles/:id/appointments', true, (req, [id]) => {
  const b = bodyOf<{ title: string; dueAt: string }>(req);
  if (!b.title || !(new Date(b.dueAt).getTime() > Date.now())) return fail(400, 'INVALID_INPUT');
  const a = { id: nid('apt'), title: b.title, dueAt: b.dueAt, reminderState: 'PENDING' };
  appointments.set(
    id ?? '',
    [...(appointments.get(id ?? '') ?? []), a].sort((x, y) => x.dueAt.localeCompare(y.dueAt)),
  );
  return ok(a, 201);
});

// ---- insights
route('GET', '/insights/:id', true, (_r, [id], w) => {
  const premium = w.tier === 'PREMIUM';
  // The profile's own prescriptions, on top of a sample year of symptoms and typed-in medicines.
  const own: TimelineEntry[] = w.prescriptions
    .filter((p) => p.profileId === id)
    .map((p) => ({
      id: p.id,
      date: dhakaDateKey(p.confirmedAt),
      kind: 'PRESCRIPTION',
      title: p.items.map((i) => [i.brandName, i.strength].filter(Boolean).join(' ')).join(', '),
      ...(p.scanned ? { scanned: true } : {}),
    }));
  return ok({
    timeline: [...own, ...TIMELINE].sort((a, b) => newest(a.date, b.date)),
    patterns: premium ? PATTERNS : [],
    patternsLocked: !premium,
  });
});

// ---- account
route('GET', '/account/settings', true, (_r, _p, w) => ok(w.settings));
route('PUT', '/account/settings', true, (req, _p, w) => {
  w.settings = { ...w.settings, ...bodyOf<Partial<World['settings']>>(req) };
  return ok(w.settings);
});
route('POST', '/account/opt-out', true, (req, _p, w) => {
  const { scope } = bodyOf<{ scope: 'SMS' | 'SUBSCRIPTION' | 'ALL' }>(req);
  if (scope !== 'SUBSCRIPTION') w.settings.smsReminders = false;
  if (scope !== 'SMS') {
    w.sub = { status: 'CANCELLED' };
    w.tier = 'FREE';
  }
  return ok({ success: true });
});
route('DELETE', '/account', true, (_r, _p, w) => {
  if (!w.stepUp) return fail(403, 'STEP_UP_REQUIRED');
  worlds.delete(w.email);
  worldsById.delete(w.userId);
  accounts.delete(w.email);
  return ok({ success: true });
});

// ---- admin
route('GET', '/admin/traces', true, (_r, _p, w) =>
  w.isAdmin ? ok({ traces: TRACES }) : fail(403, 'FORBIDDEN'),
);

// ---------------------------------------------------------------------------------------------

/**
 * A member phone's call: the handler runs on a copy of the family that holds only the member and
 * the members the admin picked (no links), and only the member's own doses can be marked.
 */
async function memberCall(
  r: Route,
  req: MockReq,
  params: string[],
  admin: World,
  d: MemberDev,
): Promise<MockRes> {
  const ids = [d.profileId, ...d.alsoSees];
  const profiles = ids
    .map((id) => admin.profiles.find((p) => p.id === id))
    .filter((p): p is Profile => !!p)
    .map((p) => ({ ...p, links: [] }));
  const visible = (id: string | undefined) => !!id && profiles.some((p) => p.id === id);
  const scoped: World = { ...admin, profiles };
  if (r.key === 'GET /doses/today') {
    const pid = (req.query.profileId as string | undefined) ?? d.profileId;
    if (!visible(pid)) return fail(403, 'FORBIDDEN');
  }
  if (r.key === 'POST /doses/:id/action') {
    const dose = admin.doses.find((x) => x.id === params[0]);
    if (!dose || dose.profileId !== d.profileId) return fail(403, 'FORBIDDEN');
  }
  if (r.key === 'GET /profiles/:id/appointments' || r.key === 'GET /insights/:id') {
    if (!visible(params[0])) return fail(403, 'FORBIDDEN');
  }
  const res = await r.handler(req, params, scoped);
  if (r.key === 'GET /circles' && res.status === 200) {
    const body = res.json as { circle: Record<string, unknown> };
    return ok({ ...body, circle: { ...body.circle, memberProfileId: d.profileId } });
  }
  return res;
}

export async function mockRequest(req: MockReq): Promise<MockRes> {
  await sleep(120); // feel like a network
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.re.exec(req.path);
    if (!m) continue;
    let w: World | null = null;
    if (r.auth && MEMBER_TOKEN.test(req.token ?? '')) {
      const d = memberOf(req.token);
      const admin = d ? worldsById.get(d.userId) : undefined;
      if (!d || !admin || !req.token?.endsWith('.access')) return fail(401, 'UNAUTHORIZED');
      if (!MEMBER_ROUTES.has(r.key)) return fail(403, 'FORBIDDEN');
      d.lastSeenAt = new Date().toISOString();
      return memberCall(r, req, m.slice(1), admin, d);
    }
    if (r.auth) {
      w = worldFor(req.token);
      if (!w) return fail(401, 'UNAUTHORIZED');
    }
    return r.handler(req, m.slice(1), w as World);
  }
  return fail(404, 'NOT_FOUND');
}
