/**
 * Shared OpenRouter Vision JSON Client with Normalization & Automatic Fallback Retry
 *
 * Centralizes fence stripping, JSON object recovery, response_format 400 fallback,
 * and visionPrimary -> visionFallback retry across prescription and lab report OCR.
 */

import { createOpenRouterClient } from '../client.js';
import { AI_CONFIG } from '../config.js';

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

export function coerceOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function coerceRequiredString(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  return value;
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

export interface OpenRouterVisionRequest<T> {
  apiKey: string;
  imageDataUriOrUrl: string;
  systemPrompt: string;
  userPrompt: string;
  useFallbackModel?: boolean;
  parseAndNormalize: (rawJson: unknown) => T;
}

/**
 * Invokes OpenRouter vision OCR across primary/fallback models with parameter and format safeguards.
 */
export async function requestOpenRouterVisionJson<T>(
  params: OpenRouterVisionRequest<T>,
): Promise<T> {
  const client = createOpenRouterClient(params.apiKey);
  const candidates = params.useFallbackModel
    ? [AI_CONFIG.models.visionFallback]
    : Array.from(new Set([AI_CONFIG.models.visionPrimary, AI_CONFIG.models.visionFallback]));

  const send = (model: string, useJsonResponseFormat: boolean) =>
    client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: params.systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: params.userPrompt },
            { type: 'image_url', image_url: { url: params.imageDataUriOrUrl } },
          ],
        },
      ],
      ...(useJsonResponseFormat ? { response_format: { type: 'json_object' as const } } : {}),
    });

  let lastError: unknown;
  for (const model of candidates) {
    try {
      let response;
      try {
        response = await send(model, true);
      } catch (err) {
        // Some OpenRouter vision models (e.g. omni/free routes) do not support response_format.
        if (!isResponseFormatUnsupportedError(err)) throw err;
        response = await send(model, false);
      }
      const rawContent = response.choices[0]?.message?.content ?? '';
      const rawJson = parseVisionJson(rawContent);
      return params.parseAndNormalize(rawJson);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Vision OCR extraction failed');
}
