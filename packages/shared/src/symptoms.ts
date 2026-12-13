import { z } from 'zod';
import { doseStatus } from './doses.js';
import { careAdvice } from './care.js';

export const journalBody = z.object({
  profileId: z.string(),
  inputText: z.string(),
  channel: z.enum(['TEXT', 'VOICE']),
  /** Proposed: continue an in-progress journal (follow-up answers). */
  sessionId: z.string().optional(),
  skip: z.boolean().optional(),
});
export type JournalBody = z.infer<typeof journalBody>;

/**
 * A prescribed medicine the person was on when a symptom was recorded: a switched-on prescription
 * whose course was running then. Medicines the app has no prescription for are not in it.
 */
export const medicineAtTime = z.object({
  name: z.string(),
  pattern: z.string(),
  mealRelation: z.string(),
  /** The picked clock times, when it has its own instead of following meals. */
  times: z.array(z.string()).optional(),
  asNeeded: z.boolean(),
  /** YYYY-MM-DD the prescription was confirmed. */
  since: z.string(),
  /** The latest dose up to that moment, if one was due in the two days before. */
  lastDose: z
    .object({ dueAt: z.string(), status: doseStatus, takenAt: z.string().optional() })
    .optional(),
});
export type MedicineAtTime = z.infer<typeof medicineAtTime>;

/** One journal entry in a summary that covers a period (several entries over days). */
export const summaryEntry = z.object({
  loggedAt: z.string(),
  symptoms: z.string(),
  onset: z.string().optional(),
  duration: z.string().optional(),
  severity: z.string().optional(),
  triggers: z.string().optional(),
  associated: z.string().optional(),
  /** The red-flag guard stopped this entry and sent the person to emergency care. */
  redFlag: z.boolean(),
  medicines: z.array(medicineAtTime).optional(),
});
export type SummaryEntry = z.infer<typeof summaryEntry>;

/** How far back a period summary reaches, in days. */
export const summaryDays = z.union([z.literal(7), z.literal(30)]);
export type SummaryDays = z.infer<typeof summaryDays>;

/** At most this many follow-up questions after the complaint. */
export const MAX_JOURNAL_QUESTIONS = 10;

/** One follow-up question and the person's answer, in their own words. `null`: they skipped it. */
export const journalQa = z.object({
  question: z.string(),
  answer: z.string().nullable(),
});
export type JournalQa = z.infer<typeof journalQa>;

export const doctorSummary = z.object({
  id: z.string().optional(),
  symptoms: z.string(),
  onset: z.string().optional(),
  duration: z.string().optional(),
  severity: z.string().optional(),
  triggers: z.string().optional(),
  associated: z.string().optional(),
  currentMedicines: z.array(z.string()),
  recentPrescriptions: z.array(z.string()),
  createdAt: z.string().optional(),
  /** Every follow-up question asked in this journal, in order, with the answer as given. */
  qa: z.array(journalQa).optional(),
  /** Present when the summary covers a period: every entry in it, oldest first. */
  period: z.object({ from: z.string(), to: z.string(), days: summaryDays }).optional(),
  entries: z.array(summaryEntry).optional(),
  /** A single entry's summary: when it was recorded, and the medicines then. */
  loggedAt: z.string().optional(),
  medicinesThen: z.array(medicineAtTime).optional(),
  /**
   * For the person, not the doctor: which department to see and how soon, from this journal and the
   * earlier days' entries. Set on a finished journal only; the doctor's summary leaves it out.
   */
  care: careAdvice.optional(),
});
export type DoctorSummary = z.infer<typeof doctorSummary>;

export const journalResponse = z.object({
  isRedFlag: z.boolean(),
  alertMessage: z.string().optional(),
  emergencyDial: z.string().optional(),
  collectedSlots: z.record(z.string(), z.string()).optional(),
  doctorSummaryReady: z.boolean(),
  /**
   * The next short Bangla follow-up question (at most MAX_JOURNAL_QUESTIONS), chosen for this
   * complaint. questionTotal is the current estimate of how many there will be: it can change as
   * the answers come in.
   */
  sessionId: z.string().optional(),
  nextQuestion: z.string().nullable().optional(),
  questionIndex: z.number().optional(),
  questionTotal: z.number().optional(),
  summary: doctorSummary.optional(),
});
export type JournalResponse = z.infer<typeof journalResponse>;

export const doctorSummaryBody = z.object({
  profileId: z.string(),
  summaryId: z.string().optional(),
  /** Every entry of the last 7 or 30 days in one summary, instead of a single entry. */
  days: summaryDays.optional(),
});
export const doctorSummaryResponse = z.object({ summary: doctorSummary });
