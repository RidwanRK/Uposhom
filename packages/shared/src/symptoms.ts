import { z } from 'zod';

export const journalBody = z.object({
  profileId: z.string(),
  inputText: z.string(),
  channel: z.enum(['TEXT', 'VOICE']),
  /** Proposed: continue an in-progress journal (follow-up answers). */
  sessionId: z.string().optional(),
  skip: z.boolean().optional(),
});
export type JournalBody = z.infer<typeof journalBody>;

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
});
export type SummaryEntry = z.infer<typeof summaryEntry>;

/** How far back a period summary reaches, in days. */
export const summaryDays = z.union([z.literal(7), z.literal(30)]);
export type SummaryDays = z.infer<typeof summaryDays>;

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
  /** Present when the summary covers a period: every entry in it, oldest first. */
  period: z.object({ from: z.string(), to: z.string(), days: summaryDays }).optional(),
  entries: z.array(summaryEntry).optional(),
});
export type DoctorSummary = z.infer<typeof doctorSummary>;

export const journalResponse = z.object({
  isRedFlag: z.boolean(),
  alertMessage: z.string().optional(),
  emergencyDial: z.string().optional(),
  collectedSlots: z.record(z.string(), z.string()).optional(),
  doctorSummaryReady: z.boolean(),
  /** Proposed: next short Bangla follow-up question (max six) and progress. */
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
