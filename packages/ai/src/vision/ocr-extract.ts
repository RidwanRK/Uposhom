/**
 * OpenRouter Vision OCR Prescription Extractor
 *
 * Primary Model: google/gemini-2.5-flash (or OPENROUTER_MODEL_VISION / OPENROUTER_MODEL)
 * Fallback Model: qwen/qwen2.5-vl-72b-instruct (or OPENROUTER_MODEL_VISION_FALLBACK)
 *
 * Adheres strictly to the schema in @uposhom/shared (uploadAndParseResponse).
 * Normalizes fenced JSON and null optional fields emitted by open-weight VL models,
 * and retries automatically with visionFallback if the primary model errors or fails validation.
 * No model output directly schedules doses — visual human confirmation is always required.
 */

import {
  type MealRelation,
  uploadAndParseResponse,
  type UploadAndParseResponse,
} from '@uposhom/shared';
import { createOpenRouterClient } from '../client.js';
import { AI_CONFIG } from '../config.js';

export interface OcrExtractionOptions {
  apiKey?: string;
  useFallbackModel?: boolean;
  mockFixture?: UploadAndParseResponse;
}

export const PRESCRIPTION_VISION_SYSTEM_PROMPT = `
You are an expert clinical prescription OCR system specializing in South Asian and Bangladeshi medical prescriptions.
Analyze the provided prescription image and extract all prescribed medicines with high precision.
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
  ]
}
Do not hallucinate medicines not visible. Never output null for omitted fields. If uncertain, assign a lower confidence (< 0.70).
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

function stripMarkdownFences(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

/**
 * Parses JSON from model content, tolerating markdown code fences or leading/trailing prose.
 */
export function parseVisionJson(rawText: string): unknown {
  const cleaned = stripMarkdownFences(rawText);
  if (!cleaned) {
    throw new Error('Empty vision model response');
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Invalid JSON returned by vision model');
  }
}

function coerceOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function coerceRequiredString(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  return value;
}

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

/**
 * Normalizes open-weight VLM payloads (e.g. null optional fields) to match uploadAndParseResponse.
 * Leaves structurally unrelated payloads intact so Zod rejects them and triggers fallback.
 */
export function normalizePrescriptionOcrPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  if (!('extractedItems' in record) && !('transcribedText' in record)) return raw;

  return {
    draftPrescriptionId: coerceOptionalString(record.draftPrescriptionId) ?? `draft-${Date.now()}`,
    transcribedText: typeof record.transcribedText === 'string' ? record.transcribedText : '',
    extractedItems: Array.isArray(record.extractedItems)
      ? record.extractedItems.map(normalizeExtractedItem)
      : record.extractedItems,
  };
}

function isResponseFormatUnsupportedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  const message = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    status === 400 &&
    (message.includes('response_format') ||
      message.includes('json_object') ||
      message.includes('structured'))
  );
}

async function requestVisionModel(
  client: ReturnType<typeof createOpenRouterClient>,
  model: string,
  imageDataUriOrUrl: string,
): Promise<UploadAndParseResponse> {
  const send = (useJsonResponseFormat: boolean) =>
    client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: PRESCRIPTION_VISION_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Extract prescription items from this image strictly into JSON.',
            },
            { type: 'image_url', image_url: { url: imageDataUriOrUrl } },
          ],
        },
      ],
      ...(useJsonResponseFormat ? { response_format: { type: 'json_object' as const } } : {}),
    });

  let response;
  try {
    response = await send(true);
  } catch (err) {
    // Some OpenRouter vision models (e.g. omni/free routes) do not support response_format.
    if (!isResponseFormatUnsupportedError(err)) throw err;
    response = await send(false);
  }

  const rawContent = response.choices[0]?.message?.content ?? '';
  const rawJson = parseVisionJson(rawContent);
  const normalized = normalizePrescriptionOcrPayload(rawJson);
  return uploadAndParseResponse.parse(normalized);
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
      transcribedText: 'Tab. Napa Extend 665mg 1+0+1 BDPC 5 days\nCap. Seclo 20mg 1+0+1 AC 14 days',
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
    };
  }

  const client = createOpenRouterClient(apiKey);
  const candidates = options.useFallbackModel
    ? [AI_CONFIG.models.visionFallback]
    : Array.from(new Set([AI_CONFIG.models.visionPrimary, AI_CONFIG.models.visionFallback]));

  let lastError: unknown;
  for (const model of candidates) {
    try {
      return await requestVisionModel(client, model, imageDataUriOrUrl);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Prescription vision extraction failed');
}
