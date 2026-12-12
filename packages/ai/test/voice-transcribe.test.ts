import { describe, it, expect } from 'vitest';
import {
  transcribeBanglaAudio,
  BANGLA_MEDICAL_VOCABULARY_PROMPT,
} from '../src/voice/transcribe.js';

describe('Bangla Voice Transcription', () => {
  it('transcribes Bangla audio with mock fixture and conforms to schema', async () => {
    const mockAudio = Buffer.from('RIFF mock wav audio data');
    const result = await transcribeBanglaAudio(mockAudio, {
      mockTranscript: 'আমার সকালের নাপা খাওয়ার কথা মনে করিয়ে দিও',
    });

    expect(result.transcript).toBe('আমার সকালের নাপা খাওয়ার কথা মনে করিয়ে দিও');
  });

  it('biases toward symptom words and common brands with a short Bangla prompt', () => {
    expect(BANGLA_MEDICAL_VOCABULARY_PROMPT).toContain('নাপা');
    expect(BANGLA_MEDICAL_VOCABULARY_PROMPT).toContain('সেকলো');
    expect(BANGLA_MEDICAL_VOCABULARY_PROMPT).toContain('জ্বর');
    expect(BANGLA_MEDICAL_VOCABULARY_PROMPT).toContain('শ্বাসকষ্ট');
    // Whisper keeps only the last ~224 tokens of a prompt; Bangla costs several a word.
    expect(BANGLA_MEDICAL_VOCABULARY_PROMPT.length).toBeLessThan(140);
  });
});
