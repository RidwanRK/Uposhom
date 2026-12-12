import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const createCompletionMock = vi.fn();

vi.mock('../src/client.js', () => ({
  createOpenRouterClient: vi.fn(() => ({
    chat: {
      completions: {
        create: createCompletionMock,
      },
    },
  })),
}));

import {
  extractPrescriptionVision,
  normalizeClinicalNotes,
  normalizePrescriptionOcrPayload,
  parseVisionJson,
} from '../src/vision/ocr-extract.js';

describe('Vision OCR Extraction Normalization & Fallback Retry', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OPENROUTER_API_KEY = 'sk-or-test-key';
    process.env.OPENROUTER_MODEL_VISION = 'nvidia/nemotron-3.5-super-vl:free';
    process.env.OPENROUTER_MODEL_VISION_FALLBACK = 'particle-ai/particle-1:free';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('strips markdown json fences and surrounding prose', () => {
    const fenced = '```json\n{"transcribedText":"Tab. Napa 500mg","extractedItems":[]}\n```';
    expect(parseVisionJson(fenced)).toEqual({
      transcribedText: 'Tab. Napa 500mg',
      extractedItems: [],
    });

    const wrapped =
      'Here is the extracted prescription:\n```json\n{"transcribedText":"Rx","extractedItems":[]}\n```\nDone.';
    expect(parseVisionJson(wrapped)).toEqual({
      transcribedText: 'Rx',
      extractedItems: [],
    });
  });

  it('normalizes null optional fields, meal aliases, string durations, and missing draft ids', () => {
    const raw = {
      draftPrescriptionId: null,
      transcribedText: 'Tab. Napa 500mg 1+0+1',
      extractedItems: [
        {
          tempId: null,
          brandName: 'Napa',
          genericName: null,
          strength: null,
          form: 'Tablet',
          pattern: '1+0+1',
          mealRelation: 'after_meal',
          durationDays: '5 days',
          confidence: null,
          isCritical: null,
          pillCount: null,
        },
      ],
    };

    const normalized = normalizePrescriptionOcrPayload(raw) as Record<string, unknown>;
    expect(typeof normalized.draftPrescriptionId).toBe('string');
    expect((normalized.draftPrescriptionId as string).startsWith('draft-')).toBe(true);

    const items = normalized.extractedItems as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      tempId: 'item-1',
      brandName: 'Napa',
      strength: '',
      form: 'Tablet',
      pattern: '1+0+1',
      mealRelation: 'PC',
      durationDays: 5,
      confidence: 0.5,
    });
  });

  it('succeeds on primary model when response contains fenced JSON and null optional fields', async () => {
    createCompletionMock.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content:
              '```json\n' +
              JSON.stringify({
                draftPrescriptionId: 'draft-nemotron-1',
                transcribedText: '1. Tab. Napa Extend 665mg\n1+0+1 5 days',
                extractedItems: [
                  {
                    tempId: 'item-1',
                    brandName: 'Napa Extend',
                    genericName: null,
                    strength: '665mg',
                    form: 'Tablet',
                    pattern: '1+0+1',
                    mealRelation: 'PC',
                    durationDays: 5,
                    confidence: 0.95,
                    pillCount: null,
                  },
                ],
              }) +
              '\n```',
          },
        },
      ],
    });

    const result = await extractPrescriptionVision('data:image/webp;base64,abc');
    expect(createCompletionMock).toHaveBeenCalledTimes(1);
    expect(createCompletionMock.mock.calls[0]?.[0]?.model).toBe(
      'nvidia/nemotron-3.5-super-vl:free',
    );
    expect(result.extractedItems[0]?.brandName).toBe('Napa Extend');
    expect(result.extractedItems[0]?.genericName).toBeUndefined();
    expect(result.extractedItems[0]?.pillCount).toBeUndefined();
  });

  it('automatically retries with visionFallback when primary fails (429 or invalid payload)', async () => {
    createCompletionMock
      .mockRejectedValueOnce(
        Object.assign(new Error('429 Provider returned error'), { status: 429 }),
      )
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                draftPrescriptionId: 'draft-fallback-1',
                transcribedText: 'Tab. Napa 500mg 1+1+1 5 days',
                extractedItems: [
                  {
                    tempId: 'item-1',
                    brandName: 'Napa',
                    strength: '500mg',
                    form: 'Tablet',
                    pattern: '1+1+1',
                    mealRelation: 'NONE',
                    durationDays: 5,
                    confidence: 0.92,
                  },
                ],
              }),
            },
          },
        ],
      });

    const result = await extractPrescriptionVision('data:image/webp;base64,abc');
    expect(createCompletionMock).toHaveBeenCalledTimes(2);
    expect(createCompletionMock.mock.calls[0]?.[0]?.model).toBe(
      'nvidia/nemotron-3.5-super-vl:free',
    );
    expect(createCompletionMock.mock.calls[1]?.[0]?.model).toBe('particle-ai/particle-1:free');
    expect(result.draftPrescriptionId).toBe('draft-fallback-1');
  });

  it('automatically retries with visionFallback when primary emits malformed JSON or non-OCR object', async () => {
    createCompletionMock
      .mockResolvedValueOnce({
        choices: [{ message: { content: '{"error": "unable to parse"}' } }],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                draftPrescriptionId: 'draft-fallback-2',
                transcribedText: 'Cap. Seclo 20mg 1+0+1 AC 14 days',
                extractedItems: [
                  {
                    tempId: 'item-1',
                    brandName: 'Seclo',
                    strength: '20mg',
                    form: 'Capsule',
                    pattern: '1+0+1',
                    mealRelation: 'AC',
                    durationDays: 14,
                    confidence: 0.9,
                  },
                ],
              }),
            },
          },
        ],
      });

    const result = await extractPrescriptionVision('data:image/webp;base64,abc');
    expect(createCompletionMock).toHaveBeenCalledTimes(2);
    expect(createCompletionMock.mock.calls[1]?.[0]?.model).toBe('particle-ai/particle-1:free');
    expect(result.extractedItems[0]?.brandName).toBe('Seclo');
  });

  it('retries the same model without response_format if provider returns 400 for response_format', async () => {
    createCompletionMock
      .mockRejectedValueOnce(
        Object.assign(new Error('400 Provider does not support response_format'), { status: 400 }),
      )
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content:
                '```json\n' +
                JSON.stringify({
                  draftPrescriptionId: 'draft-no-rf',
                  transcribedText: 'Tab. Napa 500mg 1+0+1 5 days',
                  extractedItems: [
                    {
                      tempId: 'item-1',
                      brandName: 'Napa',
                      genericName: null,
                      strength: '500mg',
                      form: 'Tablet',
                      pattern: '1+0+1',
                      mealRelation: 'PC',
                      durationDays: 5,
                      confidence: 0.91,
                    },
                  ],
                }) +
                '\n```',
            },
          },
        ],
      });

    const result = await extractPrescriptionVision('data:image/webp;base64,abc');
    expect(createCompletionMock).toHaveBeenCalledTimes(2);
    expect(createCompletionMock.mock.calls[0]?.[0]?.response_format).toEqual({
      type: 'json_object',
    });
    expect(createCompletionMock.mock.calls[1]?.[0]?.response_format).toBeUndefined();
    expect(result.draftPrescriptionId).toBe('draft-no-rf');
  });

  it('only tries visionFallback when useFallbackModel is true', async () => {
    createCompletionMock.mockRejectedValueOnce(new Error('fallback down'));

    await expect(
      extractPrescriptionVision('data:image/webp;base64,abc', { useFallbackModel: true }),
    ).rejects.toThrow('fallback down');
    expect(createCompletionMock).toHaveBeenCalledTimes(1);
    expect(createCompletionMock.mock.calls[0]?.[0]?.model).toBe('particle-ai/particle-1:free');
  });

  it('normalizes clinicalNotes including nulls, comma-separated strings, and empty objects', () => {
    expect(normalizeClinicalNotes(null)).toBeUndefined();
    expect(normalizeClinicalNotes({ symptoms: [], diagnosis: null, advice: '' })).toBeUndefined();

    const normalized = normalizeClinicalNotes({
      doctorName: 'Dr. Mahmudul Hasan',
      specialty: null,
      symptoms: 'Fever, Cough; Headache',
      diagnosis: 'Viral Fever',
      vitals: ['BP 120/80 mmHg', '  '],
      investigations: ['CBC'],
      advice: 'Drink water\nTake rest',
      followUp: 'After 7 days',
    });

    expect(normalized).toEqual({
      doctorName: 'Dr. Mahmudul Hasan',
      symptoms: ['Fever', 'Cough', 'Headache'],
      diagnosis: 'Viral Fever',
      vitals: ['BP 120/80 mmHg'],
      investigations: ['CBC'],
      advice: ['Drink water', 'Take rest'],
      followUp: 'After 7 days',
    });
  });

  it('preserves extracted clinicalNotes through extractPrescriptionVision', async () => {
    createCompletionMock.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              draftPrescriptionId: 'draft-notes-1',
              transcribedText: 'C/C: Fever\nTab. Napa 500mg 1+0+1 5 days\nFollow-up: 7 days',
              extractedItems: [
                {
                  tempId: 'item-1',
                  brandName: 'Napa',
                  strength: '500mg',
                  form: 'Tablet',
                  pattern: '1+0+1',
                  mealRelation: 'PC',
                  durationDays: 5,
                  confidence: 0.94,
                },
              ],
              clinicalNotes: {
                doctorName: 'Dr. Rahman',
                symptoms: ['Fever'],
                diagnosis: null,
                vitals: ['Temp 101 F'],
                investigations: [],
                advice: ['Rest well'],
                followUp: 'After 7 days',
              },
            }),
          },
        },
      ],
    });

    const result = await extractPrescriptionVision('data:image/webp;base64,abc');
    expect(result.clinicalNotes).toEqual({
      doctorName: 'Dr. Rahman',
      symptoms: ['Fever'],
      vitals: ['Temp 101 F'],
      investigations: [],
      advice: ['Rest well'],
      followUp: 'After 7 days',
    });
  });
});
