import { z } from 'zod';

export const transcribeResponse = z.object({ transcript: z.string() });
export type TranscribeResponse = z.infer<typeof transcribeResponse>;

export const voiceQueryBody = z.object({ profileId: z.string(), text: z.string() });
export type VoiceQueryBody = z.infer<typeof voiceQueryBody>;

export const voiceQueryResponse = z.object({ answerText: z.string() });
export type VoiceQueryResponse = z.infer<typeof voiceQueryResponse>;

/** Longest text read aloud in one request: a follow-up question or an answer is far shorter. */
export const SPEECH_MAX_CHARS = 1500;

/**
 * POST /speech/synthesize: text read aloud by the server, for phones that have no voice for the
 * language (no Bangla voice on the phone, or no Google services at all).
 */
export const speechBody = z.object({
  text: z.string().trim().min(1).max(SPEECH_MAX_CHARS),
  lang: z.enum(['bn', 'en']),
});
export type SpeechBody = z.infer<typeof speechBody>;

/** MP3, base64. */
export const speechResponse = z.object({ audio: z.string().min(1), mimeType: z.literal('audio/mpeg') });
export type SpeechResponse = z.infer<typeof speechResponse>;
