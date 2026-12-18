/**
 * The app endpoints that were missing on the server: prescription and report scans, the report
 * vault, the symptom journal and doctor summary, voice, insights, the drug finder, pharmacies, and
 * account settings. The thinking is workstream C's (packages/ai) and is only called from here; the
 * storage is B's (the domain store). Every call is checked against the user's link to the profile,
 * the same way as the rest of B's routes.
 */
import { randomUUID } from 'node:crypto';
import {
  autocompleteBrandNames,
  createDoctorSummary,
  extractReportVision,
  extractStockLines,
  findGenericAlternatives,
  getDrugById,
  getProfileInsights,
  loadDgdaCatalog,
  matchStockLine,
  processJournalTurn,
  processPrescriptionIntake,
  runTriageRouter,
  transcribeBanglaAudio,
  type CareContext,
  type DgdaDrugRecord,
  type DoseEventInfo,
  type StockLineInput,
} from '@uposhom/ai';
import { addDays, dhakaMidnight, toDhakaDate, toDhakaIso } from '@uposhom/schedule-engine';
import {
  insightsResponse,
  journalResponse,
  reportDetail,
  uploadAndParseResponse,
  type AccountSettings,
  type DoctorSummary,
  type DrugBrand,
  type GenericsResponse,
  type InsightsResponse,
  type JournalBody,
  type JournalResponse,
  type MyPharmacyResponse,
  type NearbyPharmacy,
  type ReportDetail,
  type ReportSummary,
  type SetStockManyBody,
  type StockMatch,
  type StockMatchResponse,
  type StockStatus,
  type StoreProfile,
  type SummaryDays,
  type SummaryEntry,
  type MedicineAtTime,
  CARE_HISTORY_DAYS,
  DOSE_ACTABLE_BEFORE_MINUTES,
  type TimelineEntry,
  type UploadAndParseResponse,
} from '@uposhom/shared';
import { bnDate } from './care-jobs.js';
import { DomainError } from './errors.js';
import { isMemberPrincipal } from './members.js';
import type { DomainService } from './service.js';
import { readStockFile } from './stock-file.js';
import type {
  DomainStore,
  PharmacyRecord,
  PharmacyStatRow,
  PrescriptionItemRecord,
} from './types.js';

const DAY = 86_400_000;
/**
 * "What is my next medicine?" still names a dose this late and not yet answered, the same window as
 * the app's own answer when the server cannot be reached (apps/mobile/src/utils/scheduleAnswer.ts).
 */
const NEXT_DOSE_LATE_MS = 45 * 60_000;
/** Enough journal rows for a month of several entries a day. */
const PERIOD_LOG_LIMIT = 500;
const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

/** An uploaded file, already read into memory (the routes cap it at 8 MB). */
export interface UploadedFile {
  buffer: Buffer;
  mimetype: string;
}

export interface FeatureDeps {
  store: DomainStore;
  domain: DomainService;
  now: () => Date;
  /** From A's entitlements: spends one scan from the quota, a credit or Premium. */
  useScan: (userId: string) => Promise<{ allowed: boolean }>;
  /** From A's entitlements: a paid-per-use feature, included in Premium. */
  useFeature: (userId: string, feature: 'DOCTOR_SUMMARY') => Promise<{ allowed: boolean }>;
  isPremium: (userId: string) => Promise<boolean>;
  accountType: (userId: string) => Promise<'INDIVIDUAL' | 'PHARMACY' | null>;
  /** From A's user store: the account whose number has this opaque subscriber id. */
  findUserIdBySubscriber: (subscriberId: string) => Promise<string | null>;
  /** From A's entitlements: spends one SMS from the monthly allowance. */
  useSms: (userId: string) => Promise<{ allowed: boolean }>;
  /** Counts one stock file or stock photo against the store's daily limit. */
  useStockUpload: (userId: string, kind: 'import' | 'scan') => Promise<{ allowed: boolean }>;
  log?: { warn: (obj: object, msg: string) => void };
}

/** An SMS answer stays within about three Bangla (UCS-2) segments. */
export const SMS_ANSWER_MAX_CHARS = 200;

const toDrugBrand = (d: DgdaDrugRecord): DrugBrand => ({
  id: d.id,
  nameEn: d.nameEn,
  nameBn: d.nameBn,
  generic: d.generic,
  strength: d.strength,
  form: d.form,
  manufacturer: d.manufacturer,
  indicativePrice: d.indicativePrice,
});

// ---------------------------------------------------------------- helpers

export const DHAKA_CENTER = { lat: 23.8103, lng: 90.4125 };

/** Approximate bounding box of Bangladesh, used only to detect abroad emulator GPS coordinates. */
export function isInBangladesh(p: { lat: number; lng: number }): boolean {
  return p.lat >= 20.5 && p.lat <= 26.7 && p.lng >= 88.0 && p.lng <= 92.7;
}

/**
 * Finds the owner's pharmacy row or lazily creates an empty one, keeping partner/priority flags
 * aligned with the owner's current Subscription. Safe under concurrent first-login requests
 * (e.g. GET /pharmacies/me and GET /pharmacies/me/dashboard running in parallel).
 */
export async function ensurePharmacyStore(
  store: DomainStore,
  userId: string,
  premium: boolean,
  now: Date,
): Promise<PharmacyRecord> {
  const found = await store.pharmacies.findByOwner(userId);
  if (found) {
    if (found.isPartner !== premium || found.priorityListing !== premium) {
      const updated: PharmacyRecord = { ...found, isPartner: premium, priorityListing: premium };
      await store.pharmacies.save(updated);
      return updated;
    }
    return found;
  }
  const created: PharmacyRecord = {
    id: newId('phm'),
    ownerUserId: userId,
    name: '',
    address: null,
    lat: null,
    lng: null,
    phone: null,
    openingHours: null,
    isPartner: premium,
    priorityListing: premium,
    createdAt: now,
  };
  try {
    await store.pharmacies.save(created);
    return created;
  } catch (err) {
    // Another concurrent first-login request created the row first; re-read instead of failing 500.
    const raced = await store.pharmacies.findByOwner(userId);
    if (raced) return raced;
    throw err;
  }
}

/** Great-circle distance in km. */
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function dataUri(file: UploadedFile): string {
  return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
}

const medicineLabel = (i: Pick<PrescriptionItemRecord, 'brandName' | 'strength'>) =>
  [i.brandName, i.strength].filter(Boolean).join(' ');

/** What a journal entry keeps about each medicine; the dose line is added when it is read. */
type MedicineSnapshot = Omit<MedicineAtTime, 'lastDose'> & { itemId: string };

type Prescriptions = Awaited<ReturnType<DomainStore['prescriptions']['listConfirmed']>>;

/**
 * The prescribed medicines running at `at`: confirmed by then, not switched off by then, and the
 * course not over. The same medicine on two prescriptions is listed once, from the newest.
 */
function runningAt(prescriptions: Prescriptions, at: Date): MedicineSnapshot[] {
  const day = toDhakaDate(at.getTime());
  const byName = new Map<string, MedicineSnapshot>();
  for (const { prescription: p, items } of prescriptions) {
    if (!p.confirmedAt || p.confirmedAt > at || (p.stoppedAt && p.stoppedAt <= at)) continue;
    for (const item of items) {
      if (!item.asNeeded && (item.courseEndsOn ?? '') < day) continue;
      const name = medicineLabel(item);
      if (byName.has(name.toLowerCase())) continue;
      byName.set(name.toLowerCase(), {
        itemId: item.id,
        name,
        pattern: item.parsedPattern,
        mealRelation: item.mealRelation,
        ...(item.times ? { times: item.times } : {}),
        asNeeded: item.asNeeded,
        since: toDhakaDate(p.confirmedAt.getTime()),
      });
    }
  }
  return [...byName.values()];
}

export function createFeatureService(deps: FeatureDeps) {
  const { store, domain } = deps;

  /** C's functions call OpenRouter/Groq: any failure there is the AI service, not the request. */
  async function callAi<T>(op: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof DomainError) throw err;
      deps.log?.warn(
        {
          op,
          errName: err instanceof Error ? err.name : typeof err,
          status: (err as { status?: unknown })?.status,
          errMessage: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
        },
        'ai call failed',
      );
      throw new DomainError('AI_UNAVAILABLE', 503);
    }
  }

  /** The profile to use when the app did not say: the user's own, else the first linked. */
  async function defaultProfileId(userId: string): Promise<string> {
    await domain.getCircle(userId); // makes sure the user's own profile exists
    const linked = await store.profiles.listForUser(userId);
    const id = (linked.find((l) => l.profile.userId === userId) ?? linked[0])?.profile.id;
    if (!id) throw new DomainError('NOT_FOUND', 404);
    return id;
  }

  // ---------------------------------------------------------------- prescription scan

  /**
   * POST /prescriptions/upload-and-parse: C's vision intake reads the photo; B saves a DRAFT that
   * the confirm screen then confirms by id. The photo itself is not kept yet (no object storage).
   */
  async function scanPrescription(
    userId: string,
    file: UploadedFile,
    profileId?: string,
  ): Promise<UploadAndParseResponse> {
    const pid = profileId ?? (await defaultProfileId(userId));
    await domain.access(userId, pid, true);
    if (!file.mimetype.startsWith('image/')) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'FILE_TYPE' });
    }
    if (!(await deps.useScan(userId)).allowed) {
      throw new DomainError('PAYMENT_REQUIRED', 402, { message: 'SCAN' });
    }
    const result = await callAi('scanPrescription', () => processPrescriptionIntake(dataUri(file)));
    const now = deps.now();
    const id = newId('pre');
    const items: PrescriptionItemRecord[] = result.extractedItems.map((it, i) => ({
      id: newId('itm'),
      prescriptionId: id,
      position: i,
      brandName: it.brandName.trim() || '?',
      strength: it.strength?.trim() || null,
      form: it.form?.trim() || null,
      parsedPattern: it.pattern ?? '',
      mealRelation: it.mealRelation,
      durationDays:
        Number.isInteger(it.durationDays) && it.durationDays > 0 ? it.durationDays : null,
      pillCount: typeof it.pillCount === 'number' && it.pillCount >= 0 ? it.pillCount : null,
      asNeeded: false,
      isCritical: false, // a person decides this on the confirm screen
      courseEndsOn: null,
      refillDueOn: null,
    }));
    await store.prescriptions.saveConfirmed({
      prescription: {
        id,
        profileId: pid,
        status: 'DRAFT',
        startDate: null,
        createdBy: userId,
        confirmedBy: null,
        confirmedAt: null,
        stoppedAt: null,
        scanned: true,
        clinicalNotes: result.clinicalNotes ?? null,
        summary: null,
        createdAt: now,
      },
      items,
      doses: [],
    });
    return uploadAndParseResponse.parse({
      draftPrescriptionId: id,
      transcribedText: result.transcribedText,
      extractedItems: result.extractedItems,
      ...(result.clinicalNotes !== undefined ? { clinicalNotes: result.clinicalNotes } : {}),
    });
  }

  // ---------------------------------------------------------------- reports

  async function scanReport(
    userId: string,
    file: UploadedFile,
    profileId?: string,
  ): Promise<ReportDetail> {
    const pid = profileId ?? (await defaultProfileId(userId));
    await domain.access(userId, pid, true);
    if (!file.mimetype.startsWith('image/')) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'FILE_TYPE' });
    }
    const { detail } = await callAi('scanReport', () =>
      extractReportVision(dataUri(file), { profileId: pid }),
    );
    const id = newId('rep');
    await store.reports.create(
      {
        id,
        profileId: pid,
        title: detail.testType || null,
        reportDate: ISO_DATE.test(detail.date) ? detail.date : null,
        center: detail.center || null,
        testType: detail.testType || null,
        createdBy: userId,
        createdAt: deps.now(),
      },
      detail.values.map((v) => ({
        testName: v.test,
        value: v.value,
        unit: v.unit || null,
        printedRange: v.printedRange || null,
        flag: v.flag,
        explanationBn: v.explanationBn || null,
      })),
    );
    return reportDetail.parse({ ...detail, id, profileId: pid });
  }

  async function listReports(
    userId: string,
    profileId?: string,
  ): Promise<{ reports: ReportSummary[] }> {
    let ids: string[];
    if (profileId) {
      await domain.access(userId, profileId, false);
      ids = [profileId];
    } else {
      ids = (await store.profiles.listForUser(userId)).map((l) => l.profile.id);
    }
    const rows = await store.reports.listForProfiles(ids);
    return {
      reports: rows.map((r) => ({
        id: r.id,
        date: r.reportDate ?? toDhakaDate(r.createdAt.getTime()),
        center: r.center ?? '',
        testType: r.testType ?? r.title ?? '',
        profileId: r.profileId,
      })),
    };
  }

  /** A report is a medical record: a read by anyone but the patient goes to the audit log. */
  async function getReport(userId: string, id: string): Promise<ReportDetail> {
    const found = await store.reports.findById(id);
    if (!found) throw new DomainError('NOT_FOUND', 404);
    const { profile, role } = await domain.access(userId, found.report.profileId, false);
    // A member's phone is not a user: it is logged by device. Its own reports are not logged.
    const member = isMemberPrincipal(userId);
    const ownReport = member ? role === 'CAREGIVER' : profile.userId === userId;
    if (!ownReport) {
      await store.audit.record({
        actorUserId: member ? null : userId,
        action: 'READ_REPORT',
        subjectType: 'report',
        subjectId: id,
        profileId: profile.id,
        detail: member ? { memberDevice: userId } : null,
        at: deps.now(),
      });
    }
    const r = found.report;
    return reportDetail.parse({
      id: r.id,
      date: r.reportDate ?? toDhakaDate(r.createdAt.getTime()),
      center: r.center ?? '',
      testType: r.testType ?? r.title ?? '',
      profileId: r.profileId,
      values: found.values.map((v) => ({
        test: v.testName,
        value: v.value,
        unit: v.unit ?? '',
        printedRange: v.printedRange ?? '',
        flag: v.flag,
        explanationBn: v.explanationBn ?? '',
      })),
    });
  }

  // ---------------------------------------------------------------- symptoms and summary

  /**
   * POST /symptoms/journal: after the complaint, the AI asks up to ten follow-ups a doctor would ask
   * for it, with the red-flag guard first on every turn. A finished journal (every question and
   * answer included) and any red flag are kept in symptom_logs; the summary id is that row's.
   * A finished journal also says which department to see and how soon, from this journal and the
   * profile's entries of the last CARE_HISTORY_DAYS days.
   */
  async function journal(userId: string, body: JournalBody): Promise<JournalResponse> {
    const { profile } = await domain.access(userId, body.profileId, true);
    const res = await callAi('journal', () =>
      processJournalTurn(
        body,
        {},
        { loadCareContext: () => careContext(body.profileId, profile.age) },
      ),
    );
    const now = deps.now();
    // Kept with the entry, so a later change of prescription cannot rewrite what they were on.
    const medicines =
      res.isRedFlag || res.doctorSummaryReady
        ? runningAt(await store.prescriptions.listConfirmed(body.profileId), now)
        : [];
    if (res.isRedFlag) {
      await store.symptoms.record({
        id: newId('sym'),
        profileId: body.profileId,
        source: body.channel,
        data: { kind: 'RED_FLAG', slots: res.collectedSlots ?? {}, medicines },
        redFlag: true,
        loggedAt: now,
      });
    } else if (res.doctorSummaryReady && res.summary) {
      const id = newId('sym');
      res.summary = { ...res.summary, id };
      await store.symptoms.record({
        id,
        profileId: body.profileId,
        source: body.channel,
        data: { kind: 'SUMMARY', slots: res.collectedSlots ?? {}, summary: res.summary, medicines },
        redFlag: false,
        loggedAt: now,
      });
    }
    return journalResponse.parse(res);
  }

  /**
   * The profile's journal entries and emergency warnings of the last CARE_HISTORY_DAYS days (today's
   * included), and its age: what the department advice reads besides the journal just finished.
   */
  async function careContext(profileId: string, ageYears: number | null): Promise<CareContext> {
    const nowMs = deps.now().getTime();
    const today = toDhakaDate(nowMs);
    const startMs = addDays(dhakaMidnight(today)!, -(CARE_HISTORY_DAYS - 1));
    const logs = (await store.symptoms.listForProfile(profileId, PERIOD_LOG_LIMIT)).filter(
      (l) => l.loggedAt.getTime() >= startMs && (l.redFlag || l.data['kind'] === 'SUMMARY'),
    );
    return {
      today,
      ageYears,
      history: logs.map((l) => {
        const s = (l.data['summary'] ?? {}) as Partial<DoctorSummary>;
        const slots = (l.data['slots'] ?? {}) as Record<string, string | undefined>;
        return {
          day: toDhakaDate(l.loggedAt.getTime()),
          symptoms: s.symptoms || slots['chiefComplaint'] || 'জরুরি লক্ষণ',
          severity: s.severity,
          duration: s.duration,
          redFlag: l.redFlag,
        };
      }),
    };
  }

  /**
   * For each journal entry, the medicines it was recorded under and each one's latest dose up to
   * then. An entry from before the medicines were kept with it is worked out from the
   * prescriptions.
   */
  async function medicinesForEntries(
    profileId: string,
    logs: Array<{ loggedAt: Date; data: Record<string, unknown> }>,
  ): Promise<MedicineAtTime[][]> {
    const prescriptions = await store.prescriptions.listConfirmed(profileId);
    return Promise.all(
      logs.map(async (log) => {
        const at = log.loggedAt;
        const kept = log.data['medicines'] as MedicineSnapshot[] | undefined;
        const running = kept ?? runningAt(prescriptions, at);
        if (!running.length) return [];
        // A dose can be taken a little before it is due.
        const doses = await store.doses.listForProfile(
          profileId,
          new Date(at.getTime() - 2 * DAY),
          new Date(at.getTime() + DOSE_ACTABLE_BEFORE_MINUTES * 60_000),
        );
        return running.map(({ itemId, ...medicine }) => {
          const last = doses
            .filter(
              (d) =>
                d.prescriptionItemId === itemId &&
                (d.dueAt <= at || (d.actedAt !== null && d.actedAt <= at)),
            )
            .at(-1);
          if (!last) return medicine;
          const taken = last.status === 'TAKEN' || last.status === 'TAKEN_LATE';
          return {
            ...medicine,
            lastDose: {
              dueAt: toDhakaIso(last.dueAt.getTime()),
              status: last.status,
              ...(taken && last.actedAt ? { takenAt: toDhakaIso(last.actedAt.getTime()) } : {}),
            },
          };
        });
      }),
    );
  }

  /** Current medicines and the prescriptions of the last 90 days, from confirmed prescriptions. */
  async function medicineHistory(profileId: string) {
    const now = deps.now();
    const today = toDhakaDate(now.getTime());
    const rows = await store.items.confirmedForProfile(
      profileId,
      new Date(now.getTime() - 90 * DAY),
    );
    const current = [
      ...new Set(
        rows
          .filter(
            ({ item, active }) => active && (item.asNeeded || (item.courseEndsOn ?? '') >= today),
          )
          .map(({ item }) => medicineLabel(item)),
      ),
    ];
    const byDay = new Map<string, string[]>();
    for (const { item, confirmedAt } of rows) {
      const day = toDhakaDate(confirmedAt.getTime());
      byDay.set(day, [...(byDay.get(day) ?? []), medicineLabel(item)]);
    }
    const recent = [...byDay.entries()].map(
      ([day, names]) => `${names.join(', ')} (${bnDate(day)})`,
    );
    return { current, recent };
  }

  /** POST /summaries/doctor: Premium, or a paid credit (A's CaaS), as the app's payment gate expects. */
  async function doctorSummary(
    userId: string,
    body: { profileId: string; summaryId?: string | undefined; days?: SummaryDays | undefined },
  ): Promise<{ summary: DoctorSummary }> {
    await domain.access(userId, body.profileId, false);
    if (body.days && !body.summaryId) return periodSummary(userId, body.profileId, body.days);
    let source = body.summaryId ? await store.symptoms.findById(body.summaryId) : null;
    if (body.summaryId && source?.profileId !== body.profileId)
      throw new DomainError('NOT_FOUND', 404);
    if (!source) {
      source =
        (await store.symptoms.listForProfile(body.profileId, 20)).find(
          (l) => l.data['kind'] === 'SUMMARY',
        ) ?? null;
    }
    const { current, recent } = await medicineHistory(body.profileId);

    // One payment (or Premium) per summary: the summary of a journal entry, or, with no entry,
    // one per profile per day. Opening the same summary again, or the screen reloading it, must
    // never spend a second credit or ask for a second payment.
    const today = toDhakaDate(deps.now().getTime());
    const summaryId = source?.id ?? `dsm_${body.profileId}_${today}`;
    await unlockOnce(userId, body.profileId, summaryId, today, today);

    const from = (source?.data['summary'] ?? {}) as Partial<DoctorSummary>;
    const summary = createDoctorSummary({
      id: summaryId,
      symptoms: from.symptoms || 'কোনো সাম্প্রতিক লক্ষণ নেই',
      ...(from.onset ? { onset: from.onset } : {}),
      ...(from.duration ? { duration: from.duration } : {}),
      ...(from.severity ? { severity: from.severity } : {}),
      ...(from.triggers ? { triggers: from.triggers } : {}),
      ...(from.associated ? { associated: from.associated } : {}),
      currentMedicines: current,
      recentPrescriptions: recent,
      createdAt: toDhakaIso(deps.now().getTime()),
      ...(from.qa?.length ? { qa: from.qa } : {}),
    });
    if (!source) return { summary };
    const [medicinesThen = []] = await medicinesForEntries(body.profileId, [source]);
    return {
      summary: { ...summary, loggedAt: toDhakaIso(source.loggedAt.getTime()), medicinesThen },
    };
  }

  /**
   * Spends one payment (or Premium use) the first time a summary is opened. Opening the same summary
   * again, or the screen reloading it, must never spend a second credit or ask for a second payment.
   */
  async function unlockOnce(
    userId: string,
    profileId: string,
    summaryId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<void> {
    const unlocked = await store.summaries.findById(summaryId);
    if (unlocked && unlocked.profileId === profileId) return;
    if (!(await deps.useFeature(userId, 'DOCTOR_SUMMARY')).allowed) {
      throw new DomainError('PAYMENT_REQUIRED', 402, { message: 'DOCTOR_SUMMARY' });
    }
    await store.summaries.record({
      id: summaryId,
      profileId,
      periodStart,
      periodEnd,
      objectPath: '', // the phone renders the PDF; nothing is stored until object storage exists
      chargeId: null,
      generatedAt: deps.now(),
    });
  }

  /**
   * Every journal entry of the last 7 or 30 days (today included) in one summary, oldest first: a
   * headache in the morning and a fever in the evening print as two rows of one PDF, not two PDFs.
   * One payment per profile, period and day. A period with no entry is not charged.
   */
  async function periodSummary(
    userId: string,
    profileId: string,
    days: SummaryDays,
  ): Promise<{ summary: DoctorSummary }> {
    const nowMs = deps.now().getTime();
    const today = toDhakaDate(nowMs);
    const startMs = addDays(dhakaMidnight(today)!, -(days - 1));
    const from = toDhakaDate(startMs);
    const logs = (await store.symptoms.listForProfile(profileId, PERIOD_LOG_LIMIT))
      .filter((l) => l.loggedAt.getTime() >= startMs)
      .filter((l) => l.redFlag || l.data['kind'] === 'SUMMARY')
      .sort((a, b) => a.loggedAt.getTime() - b.loggedAt.getTime());

    const medicines = await medicinesForEntries(profileId, logs);
    const entries: SummaryEntry[] = logs.map((l, i) => {
      const s = (l.data['summary'] ?? {}) as Partial<DoctorSummary>;
      const slots = (l.data['slots'] ?? {}) as Record<string, string | undefined>;
      return {
        loggedAt: toDhakaIso(l.loggedAt.getTime()),
        symptoms: s.symptoms || slots['chiefComplaint'] || 'জরুরি লক্ষণ',
        ...(s.onset ? { onset: s.onset } : {}),
        ...(s.duration ? { duration: s.duration } : {}),
        ...(s.severity ? { severity: s.severity } : {}),
        ...(s.triggers ? { triggers: s.triggers } : {}),
        ...(s.associated ? { associated: s.associated } : {}),
        redFlag: l.redFlag,
        medicines: medicines[i]!,
      };
    });

    const summaryId = `dsm_${profileId}_${days}d_${today}`;
    if (entries.length) await unlockOnce(userId, profileId, summaryId, from, today);

    const { current, recent } = await medicineHistory(profileId);
    const names = [...new Set(entries.map((e) => e.symptoms.trim()))];
    const summary = createDoctorSummary({
      id: summaryId,
      symptoms: names.length ? names.join(', ') : 'এই সময়ে কোনো লক্ষণ লেখা হয়নি',
      currentMedicines: current,
      recentPrescriptions: recent,
      createdAt: toDhakaIso(nowMs),
    });
    return { summary: { ...summary, period: { from, to: today, days }, entries } };
  }

  // ---------------------------------------------------------------- voice

  /** `lang` is the app's language: the person speaks the language the app is in. */
  async function transcribe(
    file: UploadedFile,
    lang: 'bn' | 'en' = 'bn',
  ): Promise<{ transcript: string }> {
    if (!file.mimetype.startsWith('audio/') && file.mimetype !== 'application/octet-stream') {
      throw new DomainError('INVALID_INPUT', 400, { message: 'FILE_TYPE' });
    }
    return callAi('transcribe', () => transcribeBanglaAudio(file.buffer, { language: lang }));
  }

  /**
   * POST /voice/query: C's triage router answers ("what is my next medicine?") from this profile's
   * real doses, in the app's language. Every run is traced for the admin trace screen.
   */
  async function voiceQuery(
    userId: string,
    body: { profileId: string; text: string; lang: 'bn' | 'en' },
  ): Promise<{ answerText: string }> {
    await domain.access(userId, body.profileId, false);
    const text = body.text.trim().slice(0, 500);
    if (!text) throw new DomainError('INVALID_INPUT', 400);
    return { answerText: await askRouter(userId, body.profileId, text, 'VOICE', body.lang) };
  }

  /**
   * SMS Q&A (Master Plan section 7, "Router with SMS free-text Q&A"): a free-text SMS from an
   * account holder, or from a dependent's own phone (Family Link), goes to the same read-only
   * router as a voice query, over that person's own profile. The answer costs an SMS, so it is
   * taken from the circle owner's allowance; when that is used up nothing is sent.
   */
  async function smsQuestion(input: {
    subscriberId: string;
    text: string;
  }): Promise<{ replyText: string | null; silent?: boolean }> {
    const text = input.text.trim().slice(0, 300);
    if (!text) return { replyText: null };

    let profileId: string;
    let payer: string | null;
    const dependent = (await store.profiles.findBySubscriberId(input.subscriberId))[0];
    if (dependent) {
      profileId = dependent.id;
      payer = (await store.circles.findById(dependent.circleId))?.ownerUserId ?? null;
    } else {
      const userId = await deps.findUserIdBySubscriber(input.subscriberId);
      if (!userId) return { replyText: null, silent: true };
      payer = userId;
      profileId = await defaultProfileId(userId);
    }
    if (!payer || !(await deps.useSms(payer)).allowed) return { replyText: null, silent: true };

    const answer = (await askRouter(payer, profileId, text, 'SMS')).trim();
    if (!answer) return { replyText: null };
    return {
      replyText:
        answer.length > SMS_ANSWER_MAX_CHARS
          ? `${answer.slice(0, SMS_ANSWER_MAX_CHARS - 1)}…`
          : answer,
    };
  }

  /** The triage router over one profile's own doses, read-only, traced. SMS answers in Bangla. */
  async function askRouter(
    userId: string | null,
    profileId: string,
    text: string,
    channel: 'VOICE' | 'SMS',
    lang: 'bn' | 'en' = 'bn',
  ): Promise<string> {
    const toInfo = (
      d: Awaited<ReturnType<DomainStore['doses']['listForProfile']>>[number],
    ): DoseEventInfo => ({
      id: d.id,
      brandName: d.brandName,
      dosageStrength: d.strength ?? '',
      dueTimeDhaka: toDhakaIso(d.dueAt.getTime()).slice(11, 16),
      mealRelation: d.mealRelation,
      isCritical: d.isCritical,
      status:
        d.status === 'TAKEN' || d.status === 'TAKEN_LATE'
          ? 'TAKEN'
          : d.status === 'SNOOZED'
            ? 'SNOOZED'
            : d.status === 'SCHEDULED'
              ? 'SCHEDULED'
              : d.status === 'SKIPPED'
                ? 'SKIPPED'
                : 'MISSED',
    });
    // Only ever this profile's doses, whatever id the router passes back.
    const doseFetcher = {
      async getTodayDoses() {
        const day = dhakaMidnight(toDhakaDate(deps.now().getTime()))!;
        return (
          await store.doses.listForProfile(profileId, new Date(day), new Date(addDays(day, 1)))
        ).map(toInfo);
      },
      async getNextDose() {
        const now = deps.now().getTime();
        const next = (
          await store.doses.listForProfile(
            profileId,
            new Date(now - NEXT_DOSE_LATE_MS),
            new Date(now + DAY),
          )
        ).find((d) => d.status === 'SCHEDULED' || d.status === 'SNOOZED');
        return next ? toInfo(next) : null;
      },
    };
    const result = await callAi('voiceQuery', () =>
      runTriageRouter(text, {
        profileId,
        channel,
        doseFetcher,
        lang,
        useLiveModel: true,
        onTrace: async (t) => {
          await domain.recordTrace({
            userId,
            profileId,
            channel,
            rootAgent: t.agent,
            inputPreview: t.inputPreview ?? null,
            handoffs: t.handoffs,
            toolCalls: t.toolCalls,
            durationMs: t.latencyMs,
          });
        },
      }),
    );
    return result.reply;
  }

  // ---------------------------------------------------------------- insights

  /** GET /insights/:profileId: C's pattern analytics over this profile's journals and prescriptions. */
  async function insights(userId: string, profileId: string): Promise<InsightsResponse> {
    const { profile } = await domain.access(userId, profileId, false);
    const circle = await store.circles.findById(profile.circleId);
    const premium = circle ? await deps.isPremium(circle.ownerUserId) : false;
    const timeline: TimelineEntry[] = [];
    for (const log of await store.symptoms.listForProfile(profileId, 200)) {
      const summary = log.data['summary'] as Partial<DoctorSummary> | undefined;
      if (log.data['kind'] !== 'SUMMARY' || !summary?.symptoms) continue;
      timeline.push({
        id: log.id,
        date: toDhakaDate(log.loggedAt.getTime()),
        kind: 'SYMPTOM',
        title: summary.symptoms,
      });
    }
    const catalog = loadDgdaCatalog();
    const byPrescription = new Map<
      string,
      { date: string; names: string[]; scanned: boolean; cls?: string }
    >();
    for (const { item, confirmedAt, scanned } of await store.items.confirmedForProfile(
      profileId,
      new Date(deps.now().getTime() - 365 * DAY),
    )) {
      const entry = byPrescription.get(item.prescriptionId) ?? {
        date: toDhakaDate(confirmedAt.getTime()),
        names: [],
        scanned,
      };
      entry.names.push(medicineLabel(item));
      const brand = item.brandName.toLowerCase();
      const match = catalog.find(
        (d) => d.therapeuticClass !== 'unclassified' && d.nameEn.toLowerCase() === brand,
      );
      if (match && !entry.cls) entry.cls = match.therapeuticClass;
      byPrescription.set(item.prescriptionId, entry);
    }
    for (const [id, e] of byPrescription) {
      timeline.push({
        id,
        date: e.date,
        kind: 'PRESCRIPTION',
        title: e.names.join(', '),
        ...(e.scanned ? { scanned: true } : {}),
        ...(e.cls ? { therapeuticClass: e.cls } : {}),
      });
    }
    return insightsResponse.parse(
      getProfileInsights(profileId, { additionalTimeline: timeline, isPremium: premium }),
    );
  }

  // ---------------------------------------------------------------- drugs

  /**
   * The catalogue merges two sources, so the same medicine (name, strength and form) can be listed
   * twice. Only the best-ranked copy is kept; the same name in another form (Napa 500mg Tablet and
   * Suppository) is a different medicine and stays.
   */
  function searchDrugs(q: string): { results: DrugBrand[] } {
    const query = q.trim().slice(0, 60);
    if (!query) return { results: [] };
    const seen = new Set<string>();
    const results: DrugBrand[] = [];
    for (const { drug } of autocompleteBrandNames(query, 24)) {
      const key = [drug.nameEn, drug.strength, drug.form]
        .map((s) => s.trim().toLowerCase())
        .join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(toDrugBrand(drug));
      if (results.length === 12) break;
    }
    return { results };
  }

  function generics(brand: string): GenericsResponse {
    const found = brand.trim() ? findGenericAlternatives(brand.trim()) : null;
    if (!found) throw new DomainError('NOT_FOUND', 404);
    return found;
  }

  // ---------------------------------------------------------------- pharmacies

  /**
   * GET /pharmacies: stores that signed up as Pharmacy accounts, and only those: every store
   * listed can take orders. Stock comes only from owners' own updates, never guessed. A search for
   * a medicine lists only the stores that have it in stock.
   */
  async function nearbyPharmacies(q: {
    lat?: number | undefined;
    lng?: number | undefined;
    area?: string | undefined;
    drugId?: string | undefined;
    radiusKm?: number | undefined;
  }): Promise<{ pharmacies: NearbyPharmacy[] }> {
    let origin =
      q.lat !== undefined && q.lng !== undefined && Number.isFinite(q.lat) && Number.isFinite(q.lng)
        ? { lat: q.lat, lng: q.lng }
        : DHAKA_CENTER;
    // An emulator reports a location abroad: fall back to central Dhaka, while keeping every city
    // inside Bangladesh (Chattogram, Sylhet, Rajshahi, Khulna, Rangpur, etc.).
    if (!isInBangladesh(origin)) origin = DHAKA_CENTER;
    const radius = q.radiusKm && q.radiusKm > 0 ? Math.min(q.radiusKm, 50) : 3;
    const area = q.area?.trim().toLowerCase() ?? '';

    const stock = new Map<string, { status: StockStatus; at: Date }>();
    if (q.drugId) {
      for (const s of await store.pharmacies.stockForDrug(q.drugId)) {
        stock.set(s.pharmacyId, {
          status: s.inStock ? 'IN_STOCK' : 'OUT_OF_STOCK',
          at: s.updatedAt,
        });
      }
    }

    type Place = {
      id: string;
      name: string;
      address: string;
      phone: string;
      lat: number | null;
      lng: number | null;
    };
    type Row = { p: NearbyPharmacy; d: number | null; rank: number };
    const rows: Row[] = [];
    /** Distance from the origin, or undefined when the place is not in this search. */
    const match = (p: Place): number | null | undefined => {
      const d = p.lat !== null && p.lng !== null ? km(origin, { lat: p.lat, lng: p.lng }) : null;
      if (area) {
        if (!p.name.toLowerCase().includes(area) && !p.address.toLowerCase().includes(area)) {
          return undefined;
        }
      } else if (d === null || d > radius) {
        return undefined;
      }
      return d;
    };
    const add = (p: Place, d: number | null, partner: boolean, priority: boolean) => {
      const s = stock.get(p.id);
      rows.push({
        p: {
          id: p.id,
          name: p.name,
          address: p.address,
          distanceKm: area || d === null ? null : Math.round(d * 10) / 10,
          phone: p.phone,
          isPartner: partner,
          ...(s ? { stockStatus: s.status, stockUpdatedAt: toDhakaIso(s.at.getTime()) } : {}),
        },
        d,
        rank: priority ? 0 : partner ? 1 : 2,
      });
    };

    const day = toDhakaDate(deps.now().getTime());
    const seen: PharmacyStatRow[] = [];
    for (const p of await store.pharmacies.list()) {
      if (!p.name) continue; // an owner who has not filled in the store yet
      // The owner deleted their account: the store and its phone number leave the search with them.
      if (!p.ownerUserId) continue;
      const place = {
        id: p.id,
        name: p.name,
        address: p.address ?? '',
        phone: p.phone ?? '',
        lat: p.lat,
        lng: p.lng,
      };
      const d = match(place);
      if (d === undefined) continue;
      if (q.drugId && stock.get(p.id)?.status !== 'IN_STOCK') {
        // Not listed, but its owner still sees on the dashboard what customers looked for.
        seen.push({ pharmacyId: p.id, day, drugBrandId: q.drugId, shown: 0, missed: 1 });
        continue;
      }
      // Partner and priority follow the owner's Subscription now, not the flag saved when the owner
      // last opened the app: a plan that lapsed or was cancelled loses its badge at once.
      const premium = await deps.isPremium(p.ownerUserId);
      add(place, d, premium, premium);
      // For the store's dashboard.
      seen.push({ pharmacyId: p.id, day, drugBrandId: '', shown: 1, missed: 0 });
      if (q.drugId) {
        seen.push({ pharmacyId: p.id, day, drugBrandId: q.drugId, shown: 1, missed: 0 });
      }
    }
    await store.pharmacyStats.bump(seen).catch(() => undefined);
    rows.sort((a, b) => a.rank - b.rank || (a.d ?? Infinity) - (b.d ?? Infinity));
    return { pharmacies: rows.map((r) => r.p) };
  }

  async function requireOwner(userId: string): Promise<void> {
    if ((await deps.accountType(userId)) !== 'PHARMACY') throw new DomainError('FORBIDDEN', 403);
  }

  /** The owner's store, made on first use. Partner and priority follow the store's Subscription. */
  async function ownStore(userId: string): Promise<PharmacyRecord> {
    return ensurePharmacyStore(store, userId, await deps.isPremium(userId), deps.now());
  }

  async function myPharmacy(userId: string): Promise<MyPharmacyResponse> {
    await requireOwner(userId);
    const p = await ownStore(userId);
    return {
      profile: {
        name: p.name,
        address: p.address ?? '',
        phone: p.phone ?? '',
        openingHours: p.openingHours ?? '',
        lat: p.lat,
        lng: p.lng,
        isPartner: p.isPartner,
        priorityListing: p.priorityListing,
      },
      stock: (await store.pharmacies.stockOf(p.id)).flatMap((s) => {
        const d = getDrugById(s.drugBrandId);
        return d
          ? [
              {
                drugId: d.id,
                nameEn: d.nameEn,
                nameBn: d.nameBn,
                strength: d.strength,
                status: s.inStock ? ('IN_STOCK' as const) : ('OUT_OF_STOCK' as const),
                updatedAt: toDhakaIso(s.updatedAt.getTime()),
              },
            ]
          : [];
      }),
    };
  }

  const toLatinDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));

  async function updatePharmacyProfile(
    userId: string,
    body: StoreProfile,
  ): Promise<{ success: boolean }> {
    await requireOwner(userId);
    const name = body.name.trim();
    const phone = toLatinDigits(body.phone).trim();
    if (!name || name.length > 100 || body.address.length > 300 || phone.length > 30) {
      throw new DomainError('INVALID_INPUT', 400);
    }
    // Customers call this number: a Bangladeshi mobile or landline (0 then 8–10 digits), with or
    // without +88, spaces or dashes. Empty means not filled in yet.
    if (phone && !/^(\+?88)?0\d{8,10}$/.test(phone.replace(/[\s-]/g, ''))) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'PHONE' });
    }
    const lat = body.lat ?? null;
    const lng = body.lng ?? null;
    if ((lat !== null && (lat < -90 || lat > 90)) || (lng !== null && (lng < -180 || lng > 180))) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'LOCATION' });
    }
    const p = await ownStore(userId);
    await store.pharmacies.save({
      ...p,
      name,
      address: body.address.trim(),
      phone,
      openingHours: body.openingHours.trim().slice(0, 100),
      lat,
      lng,
    });
    return { success: true };
  }

  async function setStock(
    userId: string,
    drugId: string,
    status: StockStatus,
  ): Promise<{ success: boolean }> {
    await requireOwner(userId);
    if (!getDrugById(drugId)) throw new DomainError('NOT_FOUND', 404);
    const p = await ownStore(userId);
    await store.pharmacies.setStock({
      pharmacyId: p.id,
      drugBrandId: drugId,
      inStock: status === 'IN_STOCK',
      updatedAt: deps.now(),
    });
    return { success: true };
  }

  /** PUT /pharmacies/me/stock: the reviewed list, saved only if every id is a real medicine. */
  async function setStockMany(
    userId: string,
    items: SetStockManyBody['items'],
  ): Promise<{ saved: number }> {
    await requireOwner(userId);
    const unknown = items.filter((i) => !getDrugById(i.drugId)).map((i) => i.drugId);
    if (unknown.length) {
      throw new DomainError('NOT_FOUND', 404, { details: { drugIds: unknown.slice(0, 20) } });
    }
    const p = await ownStore(userId);
    const updatedAt = deps.now();
    const rows = [...new Map(items.map((i) => [i.drugId, i.status]))].map(([id, status]) => ({
      pharmacyId: p.id,
      drugBrandId: id,
      inStock: status === 'IN_STOCK',
      updatedAt,
    }));
    await store.pharmacies.setStockMany(rows);
    return { saved: rows.length };
  }

  /** Checks every line against the catalogue, in small batches so other requests keep moving. */
  async function verifyStock(
    lines: Array<StockLineInput & { status: StockStatus }>,
  ): Promise<StockMatch[]> {
    const matches: StockMatch[] = [];
    const verified = new Map<string, StockMatch>();
    for (const [i, line] of lines.entries()) {
      if (i % 10 === 9) await new Promise((resolve) => setImmediate(resolve));
      const m = matchStockLine(line);
      // Two spellings of one medicine are one row: in stock when either is.
      const same = m.drug ? verified.get(m.drug.id) : undefined;
      if (same) {
        if (line.status === 'IN_STOCK') same.status = line.status;
        continue;
      }
      const match: StockMatch = {
        input: [line.text, line.strength, line.form].filter(Boolean).join(' '),
        result: m.result,
        drug: m.drug ? toDrugBrand(m.drug) : null,
        suggestions: m.suggestions.map(toDrugBrand),
        status: line.status,
      };
      if (m.drug) verified.set(m.drug.id, match);
      matches.push(match);
    }
    return matches;
  }

  async function countStockUpload(userId: string, kind: 'import' | 'scan'): Promise<void> {
    if (!(await deps.useStockUpload(userId, kind)).allowed) {
      throw new DomainError('RATE_LIMITED', 429, { message: 'STOCK_UPLOADS' });
    }
  }

  /** POST /pharmacies/me/stock/import: an .xlsx or CSV list, checked. Saves nothing. */
  async function importStock(userId: string, file: UploadedFile): Promise<StockMatchResponse> {
    await requireOwner(userId);
    await countStockUpload(userId, 'import');
    const { lines, truncated } = readStockFile(file.buffer);
    return { matches: await verifyStock(lines), truncated };
  }

  /** POST /pharmacies/me/stock/scan: a photo of a list, checked. Saves nothing, keeps no photo. */
  async function scanStock(userId: string, file: UploadedFile): Promise<StockMatchResponse> {
    await requireOwner(userId);
    if (!file.mimetype.startsWith('image/')) {
      throw new DomainError('INVALID_INPUT', 400, { message: 'FILE_TYPE' });
    }
    await countStockUpload(userId, 'scan');
    const lines = await callAi('scanStock', () => extractStockLines(dataUri(file)));
    const matches = await verifyStock(
      lines.map((l) => ({
        text: l.name,
        strength: l.strength,
        form: l.form,
        status: 'IN_STOCK' as const,
      })),
    );
    return { matches, truncated: false };
  }

  // ---------------------------------------------------------------- account settings

  async function getSettings(userId: string): Promise<AccountSettings> {
    const s = await store.settings.get(userId);
    return { discreetSms: s?.discreetSms ?? false, smsReminders: s?.smsReminders ?? true };
  }

  async function putSettings(
    userId: string,
    patch: Partial<AccountSettings>,
  ): Promise<AccountSettings> {
    const next = { ...(await getSettings(userId)), ...patch };
    await store.settings.put({ userId, ...next, updatedAt: deps.now() });
    return next;
  }

  return {
    smsQuestion,
    scanPrescription,
    scanReport,
    listReports,
    getReport,
    journal,
    doctorSummary,
    transcribe,
    voiceQuery,
    insights,
    searchDrugs,
    generics,
    nearbyPharmacies,
    myPharmacy,
    updatePharmacyProfile,
    setStock,
    setStockMany,
    importStock,
    scanStock,
    getSettings,
    putSettings,
  };
}

export type FeatureService = ReturnType<typeof createFeatureService>;
