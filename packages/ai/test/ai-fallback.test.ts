import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const createCompletionMock = vi.fn();
const createTranscriptionMock = vi.fn();
const createGroqTranscriptionMock = vi.fn();

vi.mock('../src/client.js', () => ({
  createOpenRouterClient: vi.fn(() => ({
    chat: {
      completions: {
        create: createCompletionMock,
      },
    },
    audio: {
      transcriptions: {
        create: createTranscriptionMock,
      },
    },
  })),
  createGroqClient: vi.fn(() => ({
    audio: {
      transcriptions: {
        create: createGroqTranscriptionMock,
      },
    },
  })),
}));

import { extractReportVision } from '../src/vision/report-vault.js';
import { runTriageRouter } from '../src/agents/router.js';
import { keepConfidentSegments, transcribeBanglaAudio } from '../src/voice/transcribe.js';

describe('Report OCR, Live Router Fallback, and Audio Retry Behavior', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_MODEL_AUDIO;
    delete process.env.GROQ_MODEL_AUDIO_FALLBACK;
    process.env.OPENROUTER_API_KEY = 'sk-or-test-key';
    process.env.OPENROUTER_MODEL_VISION = 'primary-vl:free';
    process.env.OPENROUTER_MODEL_VISION_FALLBACK = 'fallback-vl:free';
    process.env.OPENROUTER_MODEL_AGENTS = 'primary-agent:free';
    process.env.OPENROUTER_MODEL_FALLBACK = 'fallback-agent:free';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('normalizes fenced/null report payloads, marks unprinted range as UNKNOWN, and retries visionFallback on 429', async () => {
    createCompletionMock
      .mockRejectedValueOnce(Object.assign(new Error('429 Rate limited'), { status: 429 }))
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content:
                '```json\n' +
                JSON.stringify({
                  id: null,
                  date: '2026-11-28',
                  center: 'Popular Diagnostic Centre',
                  testType: 'Diabetic Profile',
                  rawTranscribedText: 'FBS 9.20 3.9 - 6.1\neAG 194 -',
                  values: [
                    { test: 'FBS', value: '9.20', unit: 'mmol/L', printedRange: '3.9 - 6.1' },
                    {
                      test: 'Estimated Average Glucose',
                      value: 194,
                      unit: null,
                      printedRange: '-',
                    },
                  ],
                }) +
                '\n```',
            },
          },
        ],
      });

    const result = await extractReportVision('data:image/webp;base64,abc', { profileId: 'prof-1' });
    expect(createCompletionMock).toHaveBeenCalledTimes(2);
    expect(createCompletionMock.mock.calls[0]?.[0]?.model).toBe('primary-vl:free');
    expect(createCompletionMock.mock.calls[1]?.[0]?.model).toBe('fallback-vl:free');
    expect(result.detail.values[0]?.flag).toBe('HIGH');
    expect(result.detail.values[1]?.flag).toBe('UNKNOWN');
    expect(result.detail.values[1]?.unit).toBe('');
  });

  it('retries agentsFallback when agentsPrimary fails or returns empty content under useLiveModel', async () => {
    createCompletionMock
      .mockRejectedValueOnce(
        Object.assign(new Error('429 Provider returned error'), { status: 429 }),
      )
      .mockResolvedValueOnce({
        choices: [{ message: { content: 'পর্যাপ্ত পানি পান করা শরীরের জন্য উপকারী।' } }],
      });

    const result = await runTriageRouter('সুস্থ থাকতে প্রতিদিন কতটুকু পানি খাওয়া উচিত?', {
      useLiveModel: true,
    });

    expect(createCompletionMock).toHaveBeenCalledTimes(2);
    expect(createCompletionMock.mock.calls[0]?.[0]?.model).toBe('primary-agent:free');
    expect(createCompletionMock.mock.calls[1]?.[0]?.model).toBe('fallback-agent:free');
    expect(result.reply).toBe('পর্যাপ্ত পানি পান করা শরীরের জন্য উপকারী।');
  });

  it('tells the model today’s doses and the app language for a free question', async () => {
    createCompletionMock.mockResolvedValueOnce({
      choices: [{ message: { content: 'Take Napa after food.' } }],
    });

    const result = await runTriageRouter('Should I take Napa before or after food?', {
      useLiveModel: true,
      lang: 'en',
      doseFetcher: {
        getTodayDoses: async () => [
          {
            id: 'd1',
            brandName: 'Napa',
            dosageStrength: '500mg',
            dueTimeDhaka: '20:30',
            mealRelation: 'PC',
            isCritical: false,
            status: 'SCHEDULED',
          },
        ],
        getNextDose: async () => null,
      },
    });

    const system = createCompletionMock.mock.calls[0]?.[0]?.messages?.[0]?.content as string;
    expect(system).toContain('concise English');
    expect(system).toContain('- Napa 500mg, 8:30 PM, after food (pending)');
    expect(system).toContain('answer only from this list');
    expect(result.toolCalls.map((t) => t.name)).toEqual(['getTodayDoses']);
    expect(result.reply).toBe('Take Napa after food.');
  });

  it('still answers a free question when the schedule cannot be read', async () => {
    createCompletionMock.mockResolvedValueOnce({
      choices: [{ message: { content: 'এখন আপনার ওষুধের তালিকা দেখতে পাচ্ছি না।' } }],
    });

    const result = await runTriageRouter('নাপা কি খাবারের আগে খাব?', {
      useLiveModel: true,
      doseFetcher: {
        getTodayDoses: async () => {
          throw new Error('database unavailable');
        },
        getNextDose: async () => null,
      },
    });

    const system = createCompletionMock.mock.calls[0]?.[0]?.messages?.[0]?.content as string;
    expect(system).toContain('concise Bangla');
    expect(system).toContain("cannot see the person's medicine schedule");
    expect(result.toolCalls).toEqual([]);
    expect(result.reply).toBe('এখন আপনার ওষুধের তালিকা দেখতে পাচ্ছি না।');
  });

  it('does not retry 3x when free multimodal audio hits 402 balance limit', async () => {
    createCompletionMock.mockRejectedValueOnce(
      Object.assign(new Error('402 This request requires at least $0.50 in balance for audio.'), {
        status: 402,
      }),
    );

    await expect(
      transcribeBanglaAudio(Buffer.from([1, 2, 3]), {
        model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      }),
    ).rejects.toThrow('402');

    expect(createCompletionMock).toHaveBeenCalledTimes(1);
    expect(createTranscriptionMock).not.toHaveBeenCalled();
  });

  it('falls back once from Whisper 402 to free multimodal audio model', async () => {
    createTranscriptionMock.mockRejectedValueOnce(new Error('402 insufficient credits'));
    createCompletionMock.mockResolvedValueOnce({
      choices: [{ message: { content: 'আমার সকালের নাপা খাওয়ার কথা মনে করিয়ে দিও' } }],
    });

    const result = await transcribeBanglaAudio(Buffer.from([1, 2, 3]), { model: 'whisper-1' });
    expect(createTranscriptionMock).toHaveBeenCalledTimes(1);
    expect(createCompletionMock).toHaveBeenCalledTimes(1);
    expect(createCompletionMock.mock.calls[0]?.[0]?.model).toBe(
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    );
    expect(result.transcript).toBe('আমার সকালের নাপা খাওয়ার কথা মনে করিয়ে দিও');
  });

  it('routes audio to Groq whisper-large-v3 when GROQ_API_KEY is set', async () => {
    process.env.GROQ_API_KEY = 'gsk_test_groq_key';
    createGroqTranscriptionMock.mockResolvedValueOnce({
      text: 'আমার সকালের নাপা খাওয়ার কথা মনে করিয়ে দিও',
    });

    const result = await transcribeBanglaAudio(Buffer.from([1, 2, 3]));
    expect(createGroqTranscriptionMock).toHaveBeenCalledTimes(1);
    expect(createGroqTranscriptionMock.mock.calls[0]?.[0]?.model).toBe('whisper-large-v3');
    expect(createGroqTranscriptionMock.mock.calls[0]?.[0]?.language).toBe('bn');
    expect(createGroqTranscriptionMock.mock.calls[0]?.[0]?.response_format).toBe('verbose_json');
    expect(createCompletionMock).not.toHaveBeenCalled();
    expect(result.transcript).toBe('আমার সকালের নাপা খাওয়ার কথা মনে করিয়ে দিও');
  });

  it('transcribes English with an English prompt when the app is in English', async () => {
    process.env.GROQ_API_KEY = 'gsk_test_groq_key';
    createGroqTranscriptionMock.mockResolvedValueOnce({ text: 'When is my next medicine?' });

    const result = await transcribeBanglaAudio(Buffer.from([1, 2, 3]), { language: 'en' });
    const sent = createGroqTranscriptionMock.mock.calls[0]?.[0];
    expect(sent?.language).toBe('en');
    expect(sent?.prompt).toMatch(/next medicine/);
    expect(result.transcript).toBe('When is my next medicine?');
  });

  it('falls back from Groq whisper-large-v3 to whisper-large-v3-turbo on error', async () => {
    process.env.GROQ_API_KEY = 'gsk_test_groq_key';
    createGroqTranscriptionMock
      .mockRejectedValueOnce(Object.assign(new Error('429 Rate limit reached'), { status: 429 }))
      .mockResolvedValueOnce({
        text: 'পরবর্তী প্রেসারের ওষুধ কখন খাব?',
      });

    const result = await transcribeBanglaAudio(Buffer.from([1, 2, 3]));
    expect(createGroqTranscriptionMock).toHaveBeenCalledTimes(2);
    expect(createGroqTranscriptionMock.mock.calls[0]?.[0]?.model).toBe('whisper-large-v3');
    expect(createGroqTranscriptionMock.mock.calls[1]?.[0]?.model).toBe('whisper-large-v3-turbo');
    expect(result.transcript).toBe('পরবর্তী প্রেসারের ওষুধ কখন খাব?');
  });
});

describe('Whisper segment filter', () => {
  it('drops segments invented from silence or looping, and sign-offs heard in noise', () => {
    const text = keepConfidentSegments('ignored', [
      { text: ' দুই দিন ধরে জ্বর', avg_logprob: -0.3, no_speech_prob: 0.05, compression_ratio: 1.2 },
      { text: ' সাবস্ক্রাইব করুন', avg_logprob: -1.4, no_speech_prob: 0.8, compression_ratio: 1.1 },
      {
        text: ' ব্যথা ব্যথা ব্যথা ব্যথা',
        avg_logprob: -0.5,
        no_speech_prob: 0.1,
        compression_ratio: 3.1,
      },
      { text: ' আর কাশি।', avg_logprob: -0.4, no_speech_prob: 0.1, compression_ratio: 1.3 },
    ]);
    expect(text).toBe('দুই দিন ধরে জ্বর আর কাশি।');
    expect(keepConfidentSegments('ধন্যবাদ।')).toBe('');
    expect(keepConfidentSegments('মাথা ব্যথা, ধন্যবাদ')).toBe('মাথা ব্যথা, ধন্যবাদ');
  });
});
