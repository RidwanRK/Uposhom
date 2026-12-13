import { z } from 'zod';
import { clockTime, mealRelation } from './common.js';

export const brandMatchStatus = z.enum([
  'exact',
  'auto_corrected',
  'needs_confirmation',
  'unmatched',
]);
export type BrandMatchStatus = z.infer<typeof brandMatchStatus>;

export const brandSuggestion = z.object({
  id: z.string(),
  nameEn: z.string(),
  nameBn: z.string(),
  generic: z.string(),
  strength: z.string(),
  form: z.string(),
  score: z.number(),
});
export type BrandSuggestion = z.infer<typeof brandSuggestion>;

export const extractedItem = z.object({
  tempId: z.string(),
  brandName: z.string(),
  /** What the AI originally read from the prescription before DB matching/correction. */
  rawBrandName: z.string().optional(),
  brandMatchStatus: brandMatchStatus.optional(),
  matchedDrugId: z.string().optional(),
  /** Closest distinct medicine candidates from the DGDA catalog for quick confirmation. */
  brandSuggestions: z.array(brandSuggestion).optional(),
  genericName: z.string().optional(),
  strength: z.string(),
  form: z.string(),
  pattern: z.string(),
  mealRelation,
  durationDays: z.number(),
  confidence: z.number(), // 0-1
  isCritical: z.boolean().optional(), // the model never decides this; a person does
  pillCount: z.number().optional(),
});
export type ExtractedItem = z.infer<typeof extractedItem>;

/** Structured doctor's notes extracted from a prescription (all fields optional & editable). */
export const prescriptionClinicalNotes = z.object({
  doctorName: z.string().optional(),
  specialty: z.string().optional(),
  visitDate: z.string().optional(),
  symptoms: z.array(z.string()).default([]),
  diagnosis: z.string().optional(),
  vitals: z.array(z.string()).default([]),
  investigations: z.array(z.string()).default([]),
  advice: z.array(z.string()).default([]),
  followUp: z.string().optional(),
});
export type PrescriptionClinicalNotes = z.infer<typeof prescriptionClinicalNotes>;

/** Bilingual plain-language guide for one confirmed medicine. */
export const prescriptionMedicineGuide = z.object({
  brandName: z.string(),
  dosageStrength: z.string(),
  genericName: z.string().optional(),
  purposeBn: z.string().optional(),
  purposeEn: z.string().optional(),
  scheduleBn: z.string(),
  scheduleEn: z.string(),
  precautionsBn: z.string().optional(),
  precautionsEn: z.string().optional(),
  dietaryAdviceBn: z.string().optional(),
  dietaryAdviceEn: z.string().optional(),
  isCritical: z.boolean(),
});
export type PrescriptionMedicineGuide = z.infer<typeof prescriptionMedicineGuide>;

/** Bilingual patient-friendly summary persisted on a confirmed prescription. */
export const prescriptionStructuredSummary = z.object({
  overviewBn: z.string(),
  overviewEn: z.string(),
  medicineGuides: z.array(prescriptionMedicineGuide).default([]),
  generatedAt: z.string(),
  usedFallback: z.boolean().optional(),
});
export type PrescriptionStructuredSummary = z.infer<typeof prescriptionStructuredSummary>;

export const uploadAndParseResponse = z.object({
  draftPrescriptionId: z.string(),
  transcribedText: z.string(),
  extractedItems: z.array(extractedItem),
  clinicalNotes: prescriptionClinicalNotes.optional(),
});
export type UploadAndParseResponse = z.infer<typeof uploadAndParseResponse>;

export const confirmItem = z.object({
  brandName: z.string(),
  dosageStrength: z.string(),
  form: z.string(),
  parsedPattern: z.string(),
  mealRelation,
  /**
   * Clock times a person picked for a medicine not related to food (mealRelation NONE): one per dose
   * of the day, in the order of the pattern. Left out, its doses fall at the profile's meal times.
   */
  times: z.array(clockTime).optional(),
  durationDays: z.number(),
  isCritical: z.boolean(),
  pillCount: z.number().optional(),
});
export type ConfirmItem = z.infer<typeof confirmItem>;

export const confirmBody = z.object({
  profileId: z.string(),
  items: z.array(confirmItem),
  clinicalNotes: prescriptionClinicalNotes.optional(),
});
export const confirmResponse = z.object({
  prescriptionId: z.string(),
  status: z.string(),
  scheduledEventsCount: z.number(),
  firstDoseAt: z.string().nullable().optional(),
  banglaSummary: z.string(),
  clinicalNotes: prescriptionClinicalNotes.nullable().optional(),
  summary: prescriptionStructuredSummary.nullable().optional(),
});
export type ConfirmResponse = z.infer<typeof confirmResponse>;

/** One medicine of a confirmed prescription, as it was confirmed. */
export const prescriptionMedicine = z.object({
  brandName: z.string(),
  strength: z.string().nullable(),
  form: z.string().nullable(),
  pattern: z.string(),
  mealRelation,
  /** The picked clock times, when it has its own instead of following meals. */
  times: z.array(z.string()).optional(),
  durationDays: z.number().nullable(),
  asNeeded: z.boolean(),
  isCritical: z.boolean(),
  /** YYYY-MM-DD, the last day of the course. Null for an as-needed medicine. */
  courseEndsOn: z.string().nullable(),
});
export type PrescriptionMedicine = z.infer<typeof prescriptionMedicine>;

/** A confirmed prescription of a profile, switched on (its medicines are current) or off. */
export const prescriptionSummary = z.object({
  id: z.string(),
  profileId: z.string(),
  confirmedAt: z.string(), // ISO with +06:00
  active: z.boolean(),
  items: z.array(prescriptionMedicine),
  clinicalNotes: prescriptionClinicalNotes.nullable().optional(),
  summary: prescriptionStructuredSummary.nullable().optional(),
});
export type PrescriptionSummary = z.infer<typeof prescriptionSummary>;

/** GET /profiles/:id/prescriptions, newest first. */
export const prescriptionsResponse = z.object({ prescriptions: z.array(prescriptionSummary) });
export type PrescriptionsResponse = z.infer<typeof prescriptionsResponse>;

/** PUT /prescriptions/:id/active */
export const setPrescriptionActiveBody = z.object({ active: z.boolean() });
