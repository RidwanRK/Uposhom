/**
 * Google Cloud Text-to-Speech, for phones that cannot read a language aloud themselves (no Bangla
 * voice installed, or no Google services at all, as on newer Huawei phones). The app tries the
 * phone's own voice first; this is the fallback, so most text never reaches it.
 *
 * Only `text:synthesize`, MP3 out. Bangla is bn-IN: Google Cloud has no bn-BD voice, and the written
 * language is the same. A voice name can be set (GOOGLE_TTS_VOICE_BN), else Google picks its default
 * voice for the language, which is the cheapest tier.
 */
export interface SpeechClient {
  /** MP3 audio of `text`, base64. */
  synthesize(input: { text: string; lang: 'bn' | 'en' }): Promise<string>;
}

/** Google failed, timed out or refused the key. The route answers SERVICE_TROUBLE. */
export class SpeechUnavailable extends Error {
  constructor(readonly status: number | 'timeout' | 'network' | 'empty') {
    super(`speech unavailable: ${status}`);
    this.name = 'SpeechUnavailable';
  }
}

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';

const LANGUAGE_CODE = { bn: 'bn-IN', en: 'en-US' } as const;

/** A little slower than normal, like the phone's voice: most people using this are older. */
const SPEAKING_RATE = 0.9;

export function createGoogleSpeech(opts: {
  apiKey: string;
  voices?: { bn?: string | undefined; en?: string | undefined };
  fetch?: typeof fetch;
  timeoutMs?: number;
}): SpeechClient {
  const fetchImpl = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 8000;

  return {
    async synthesize({ text, lang }) {
      const name = opts.voices?.[lang];
      let res: Response;
      try {
        res = await fetchImpl(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': opts.apiKey },
          body: JSON.stringify({
            input: { text },
            voice: { languageCode: LANGUAGE_CODE[lang], ...(name ? { name } : {}) },
            audioConfig: { audioEncoding: 'MP3', speakingRate: SPEAKING_RATE },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const n = (err as { name?: string }).name;
        throw new SpeechUnavailable(n === 'TimeoutError' ? 'timeout' : 'network');
      }
      if (!res.ok) throw new SpeechUnavailable(res.status);
      const json = (await res.json().catch(() => null)) as { audioContent?: string } | null;
      if (!json?.audioContent) throw new SpeechUnavailable('empty');
      return json.audioContent;
    },
  };
}
