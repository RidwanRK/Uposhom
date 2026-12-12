/**
 * OpenRouter Vision OCR Prescription Extractor
 *
 * Primary Model: particle-ai/particle-1:free (or OPENROUTER_MODEL_VISION / OPENROUTER_MODEL)
 * Fallback Model: nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free (or OPENROUTER_MODEL_VISION_FALLBACK)
 *
 * Adheres strictly to the schema in @uposhom/shared (uploadAndParseResponse).
 * Normalizes fenced JSON and null optional fields emitted by open-weight VL models,
 * and retries automatically with visionFallback if the primary model errors or fails validation.
 * No model output directly schedules doses — visual human confirmation is always required.
 */

import {
  type MealRelation,
  type PrescriptionClinicalNotes,
  uploadAndParseResponse,
  type UploadAndParseResponse,
} from '@uposhom/shared';
import { AI_CONFIG } from '../config.js';
import {
  coerceOptionalString,
  coerceRequiredString,
  parseVisionJson,
  requestOpenRouterVisionJson,
} from './openrouter-vision.js';

export { parseVisionJson };

export interface OcrExtractionOptions {
  apiKey?: string;
  useFallbackModel?: boolean;
  mockFixture?: UploadAndParseResponse;
}

export const PRESCRIPTION_VISION_SYSTEM_PROMPT = `
You are an expert clinical prescription OCR system specializing in South Asian and Bangladeshi medical prescriptions.
Analyze the provided prescription image and extract all prescribed medicines and doctor's clinical notes with high precision.
Output strictly valid JSON complying with the following schema:
{
  "draftPrescriptionId": "draft-<timestamp>",
  "transcribedText": "Full text transcribed from prescription...",
  "extractedItems": [
    {
      "tempId": "item-1",
      "brandName": "Exact Brand Name (e.g. Napa Extend)",
      "genericName": "Generic if mentioned (omit field if unknown; do not use null)",
      "strength": "e.g. 665mg",
      "form": "Tablet | Capsule | Syrup | Inhaler | Drop | Injection",
      "pattern": "Dosage pattern as written (e.g. 1+0+1, 1-0-1, 1+1+1, OD, BD, TDS)",
      "mealRelation": "AC | PC | WITH_MEAL | NONE",
      "durationDays": Number of days (e.g. 5, 14, 30; use 0 if duration is not written),
      "confidence": Number between 0.0 and 1.0,
      "pillCount": "Optional total number of units if written (omit field if unknown; do not use null)"
    }
  ],
  "clinicalNotes": {
    "doctorName": "Doctor name if visible (omit if absent)",
    "specialty": "Doctor specialty/qualification if visible (omit if absent)",
    "visitDate": "Visit date if visible (omit if absent)",
    "symptoms": ["Chief complaints / C/C written by the doctor"],
    "diagnosis": "Written diagnosis / Dx if explicitly stated (omit if absent; NEVER invent a diagnosis)",
    "vitals": ["O/E vitals written, e.g. BP 130/80 mmHg, Pulse 78/min, Temp 100.4 F"],
    "investigations": ["Tests or imaging advised, e.g. CBC, HbA1c"],
    "advice": ["General advice, diet, rest, hydration instructions written by the doctor"],
    "followUp": "Follow-up instruction if written (e.g. Review after 7 days; omit if absent)"
  }
}
Do not hallucinate medicines, symptoms, vitals, or diagnoses not visible on the prescription. Never output null for omitted fields. If uncertain about a medicine, assign a lower confidence (< 0.70).
`.trim();

const MEAL_RELATION_MAP: Record<string, MealRelation> = {
  AC: 'AC',
  BEFORE_MEAL: 'AC',
  'BEFORE MEAL': 'AC',
  PC: 'PC',
  AFTER_MEAL: 'PC',
  'AFTER MEAL': 'PC',
  WITH_MEAL: 'WITH_MEAL',
  'WITH MEAL': 'WITH_MEAL',
  NONE: 'NONE',
};

function coerceOptionalNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  }
  return undefined;
}

function coerceDurationDays(value: unknown): unknown {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(?:days?|d)?\s*$/i.exec(value);
    if (match) return Number(match[1]);
  }
  return value;
}

function coerceConfidence(value: unknown): unknown {
  if (value === null || value === undefined) return 0.5;
  const num = coerceOptionalNumber(value);
  if (num !== undefined) return Math.min(1, Math.max(0, num));
  return value;
}

function normalizeMealRelation(value: unknown): MealRelation {
  if (typeof value !== 'string') return 'NONE';
  return MEAL_RELATION_MAP[value.trim().toUpperCase()] ?? 'NONE';
}

function normalizeExtractedItem(rawItem: unknown, index: number): unknown {
  if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return rawItem;
  const item = rawItem as Record<string, unknown>;
  const genericName = coerceOptionalString(item.genericName);
  const pillCount = coerceOptionalNumber(item.pillCount);

  return {
    tempId: coerceOptionalString(item.tempId) ?? `item-${index + 1}`,
    brandName: coerceRequiredString(item.brandName),
    ...(genericName !== undefined ? { genericName } : {}),
    strength: coerceRequiredString(item.strength),
    form: coerceRequiredString(item.form),
    pattern: coerceRequiredString(item.pattern),
    mealRelation: normalizeMealRelation(item.mealRelation),
    durationDays: coerceDurationDays(item.durationDays),
    confidence: coerceConfidence(item.confidence),
    ...(typeof item.isCritical === 'boolean' ? { isCritical: item.isCritical } : {}),
    ...(pillCount !== undefined ? { pillCount } : {}),
  };
}

function coerceStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === 'string' ? v.trim() : ''))
      .filter((v) => v.length > 0);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

/**
 * Normalizes optional clinical notes emitted by VLMs (handling nulls and comma-separated strings).
 * Returns undefined when no clinical note fields were present.
 */
export function normalizeClinicalNotes(raw: unknown): PrescriptionClinicalNotes | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const doctorName = coerceOptionalString(r.doctorName);
  const specialty = coerceOptionalString(r.specialty);
  const visitDate = coerceOptionalString(r.visitDate);
  const diagnosis = coerceOptionalString(r.diagnosis);
  const followUp = coerceOptionalString(r.followUp);
  const symptoms = coerceStringList(r.symptoms);
  const vitals = coerceStringList(r.vitals);
  const investigations = coerceStringList(r.investigations);
  const advice = coerceStringList(r.advice);

  const hasAny =
    Boolean(doctorName || specialty || visitDate || diagnosis || followUp) ||
    symptoms.length > 0 ||
    vitals.length > 0 ||
    investigations.length > 0 ||
    advice.length > 0;
  if (!hasAny) return undefined;

  return {
    ...(doctorName !== undefined ? { doctorName } : {}),
    ...(specialty !== undefined ? { specialty } : {}),
    ...(visitDate !== undefined ? { visitDate } : {}),
    symptoms,
    ...(diagnosis !== undefined ? { diagnosis } : {}),
    vitals,
    investigations,
    advice,
    ...(followUp !== undefined ? { followUp } : {}),
  };
}

/**
 * Normalizes open-weight VLM payloads (e.g. null optional fields) to match uploadAndParseResponse.
 * Leaves structurally unrelated payloads intact so Zod rejects them and triggers fallback.
 */
export function normalizePrescriptionOcrPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  if (!('extractedItems' in record) && !('transcribedText' in record)) return raw;

  const clinicalNotes = normalizeClinicalNotes(record.clinicalNotes);

  return {
    draftPrescriptionId: coerceOptionalString(record.draftPrescriptionId) ?? `draft-${Date.now()}`,
    transcribedText: typeof record.transcribedText === 'string' ? record.transcribedText : '',
    extractedItems: Array.isArray(record.extractedItems)
      ? record.extractedItems.map(normalizeExtractedItem)
      : record.extractedItems,
    ...(clinicalNotes !== undefined ? { clinicalNotes } : {}),
  };
}

/**
 * Extracts structured prescription JSON from an image URL or Base64 data URI.
 */
export async function extractPrescriptionVision(
  imageDataUriOrUrl: string,
  options: OcrExtractionOptions = {},
): Promise<UploadAndParseResponse> {
  // If mock fixture is supplied or CI environment without live key, return fixture
  if (options.mockFixture) {
    return uploadAndParseResponse.parse(options.mockFixture);
  }

  const apiKey = options.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey.startsWith('mock-')) {
    // Return safe default mock response for local test runs
    return {
      draftPrescriptionId: `draft-${Date.now()}`,
      transcribedText:
        'C/C: Fever, body ache, acidity for 3 days\nO/E: Temp 100.4 F, BP 120/80 mmHg\nTab. Napa Extend 665mg 1+0+1 BDPC 5 days\nCap. Seclo 20mg 1+0+1 AC 14 days\nAdv: Drink plenty of water, take rest\nFollow-up: After 7 days',
      extractedItems: [
        {
          tempId: 'item-1',
          brandName: 'Napa Extend',
          genericName: 'Paracetamol',
          strength: '665mg',
          form: 'Tablet',
          pattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 5,
          confidence: 0.95,
          pillCount: 10,
        },
        {
          tempId: 'item-2',
          brandName: 'Seclo',
          genericName: 'Omeprazole',
          strength: '20mg',
          form: 'Capsule',
          pattern: '1+0+1',
          mealRelation: 'AC',
          durationDays: 14,
          confidence: 0.94,
          pillCount: 28,
        },
      ],
      clinicalNotes: {
        symptoms: ['Fever', 'Body ache', 'Acidity'],
        vitals: ['Temp 100.4 F', 'BP 120/80 mmHg'],
        investigations: [],
        advice: ['Drink plenty of water', 'Take rest'],
        followUp: 'After 7 days',
      },
    };
  }

  // Keep reference to AI_CONFIG documented at module boundary; resolution occurs inside requestOpenRouterVisionJson.
  void AI_CONFIG.models.visionPrimary;
  return requestOpenRouterVisionJson({
    apiKey,
    imageDataUriOrUrl,
    systemPrompt: PRESCRIPTION_VISION_SYSTEM_PROMPT,
    userPrompt: 'Extract prescription items from this image strictly into JSON.',
    useFallbackModel: options.useFallbackModel,
    parseAndNormalize: (rawJson) =>
      uploadAndParseResponse.parse(normalizePrescriptionOcrPayload(rawJson)),
  });
}
