import { z } from 'zod';

export const doseStatus = z.enum([
  'SCHEDULED',
  'TAKEN',
  'TAKEN_LATE',
  'SNOOZED',
  'SKIPPED',
  'MISSED',
]);
export type DoseStatus = z.infer<typeof doseStatus>;

/**
 * A dose can be answered (taken, snoozed or skipped) from this many minutes before it is due, never
 * earlier: a night dose cannot be marked in the afternoon. The API enforces it (DOSE_NOT_DUE) and the
 * app keeps the buttons locked until then.
 */
export const DOSE_ACTABLE_BEFORE_MINUTES = 30;

/** The moment a dose's buttons open (epoch ms). */
export function doseOpensAt(dueAt: string | Date): number {
  return new Date(dueAt).getTime() - DOSE_ACTABLE_BEFORE_MINUTES * 60_000;
}

export const dose = z.object({
  id: z.string(),
  time: z.string().optional(), // server display string; the app formats dueAt itself
  dueAt: z.string(), // ISO with +06:00
  medicine: z.string(),
  form: z.string().optional(),
  instructions: z.string().optional(),
  status: doseStatus,
  takenAt: z.string().nullable().optional(),
  isCritical: z.boolean().optional(),
  /** Optional additions: Bangla brand name and strength for the card badge. */
  medicineBn: z.string().optional(),
  strength: z.string().optional(),
  mealRelation: z.string().optional(),
  profileId: z.string().optional(),
});
export type Dose = z.infer<typeof dose>;

export const todayDosesResponse = z.object({
  date: z.string(),
  timezone: z.string(),
  doses: z.array(dose),
  adherenceRate: z.number().nullable().optional(),
});
export type TodayDosesResponse = z.infer<typeof todayDosesResponse>;

/**
 * POST /profiles/:id/quick-dose: a medicine just taken that is on no schedule (a headache, a fever).
 * It is recorded as taken now. There is nothing to remind about, and it is not a prescription.
 */
export const quickDoseBody = z.object({
  brandName: z.string().trim().min(1).max(120),
  dosageStrength: z.string().trim().max(60).optional(),
  form: z.string().trim().max(40).optional(),
});
export type QuickDoseBody = z.infer<typeof quickDoseBody>;
export const quickDoseResponse = z.object({ dose });
export type QuickDoseResponse = z.infer<typeof quickDoseResponse>;

export const doseAction = z.enum(['TAKEN', 'SNOOZE', 'SKIP']);
export type DoseAction = z.infer<typeof doseAction>;

export const doseActionBody = z.object({
  action: doseAction,
  snoozeMinutes: z.number().optional(),
  skipReason: z.string().optional(),
});
export type DoseActionBody = z.infer<typeof doseActionBody>;

export const doseActionResponse = z.object({
  success: z.boolean(),
  doseId: z.string(),
  newStatus: doseStatus,
  updatedAdherenceRate: z.number().nullable().optional(),
});
export type DoseActionResponse = z.infer<typeof doseActionResponse>;
