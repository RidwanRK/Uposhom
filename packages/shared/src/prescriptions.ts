import { z } from 'zod';
import { mealRelation } from './common.js';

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

export const uploadAndParseResponse = z.object({
  draftPrescriptionId: z.string(),
  transcribedText: z.string(),
  extractedItems: z.array(extractedItem),
});
export type UploadAndParseResponse = z.infer<typeof uploadAndParseResponse>;

export const confirmItem = z.object({
  brandName: z.string(),
  dosageStrength: z.string(),
  form: z.string(),
  parsedPattern: z.string(),
  mealRelation,
  durationDays: z.number(),
  isCritical: z.boolean(),
  pillCount: z.number().optional(),
});
export type ConfirmItem = z.infer<typeof confirmItem>;

export const confirmBody = z.object({ profileId: z.string(), items: z.array(confirmItem) });
export const confirmResponse = z.object({
  prescriptionId: z.string(),
  status: z.string(),
  scheduledEventsCount: z.number(),
  firstDoseAt: z.string().nullable().optional(),
  banglaSummary: z.string(),
});
export type ConfirmResponse = z.infer<typeof confirmResponse>;

/** One medicine of a confirmed prescription, as it was confirmed. */
export const prescriptionMedicine = z.object({
  brandName: z.string(),
  strength: z.string().nullable(),
  form: z.string().nullable(),
  pattern: z.string(),
  mealRelation,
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
});
export type PrescriptionSummary = z.infer<typeof prescriptionSummary>;

/** GET /profiles/:id/prescriptions, newest first. */
export const prescriptionsResponse = z.object({ prescriptions: z.array(prescriptionSummary) });
export type PrescriptionsResponse = z.infer<typeof prescriptionsResponse>;

/** PUT /prescriptions/:id/active */
export const setPrescriptionActiveBody = z.object({ active: z.boolean() });
