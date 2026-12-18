import type { FastifyInstance } from 'fastify';
import { speechBody, speechResponse } from '@uposhom/shared';
import { ApiError } from '../errors.js';
import { SpeechUnavailable, type SpeechClient } from '../speech/google.js';
import type { RateLimitStore } from '../stores/types.js';
import { useApiErrors } from './billing.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Per account per day, counting only what Google is asked for (repeats come from the cache). A
 * symptom journal is up to ten questions and a summary, so 200 is many journals a day; it is a
 * ceiling on what one stolen token can spend. The project-wide cap belongs in Google Cloud's quota.
 */
export const SPEECH_LIMITS = { perDay: 200 } as const;

/**
 * The same sentences are read again and again (the opening prompt, common follow-up questions), so
 * recent audio is kept in memory. Bounded: oldest out first.
 */
const CACHE_ENTRIES = 300;

/**
 * POST /api/v1/speech/synthesize: text read aloud by Google Cloud Text-to-Speech, for phones that
 * cannot read the language themselves. Without a key (GOOGLE_TTS_API_KEY unset) it answers
 * SERVICE_TROUBLE and the app says the phone has no voice for the language, as before.
 */
export function speechRoutes(deps: {
  speech: SpeechClient | undefined;
  rateLimit: RateLimitStore;
  now: () => Date;
  log: { warn: (obj: object, msg: string) => void };
}) {
  const cache = new Map<string, string>();

  const remember = (key: string, audio: string) => {
    cache.delete(key);
    cache.set(key, audio);
    if (cache.size > CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  };

  return async function register(app: FastifyInstance): Promise<void> {
    useApiErrors(app);
    app.addHook('preHandler', app.authenticate);

    app.post('/synthesize', async (req) => {
      const body = speechBody.safeParse(req.body);
      if (!body.success) throw new ApiError('INVALID_INPUT', 400);
      if (!deps.speech) throw new ApiError('SERVICE_TROUBLE', 503);
      const { text, lang } = body.data;

      const key = `${lang}\n${text}`;
      const hit = cache.get(key);
      if (hit) {
        remember(key, hit); // most recently used
        return speechResponse.parse({ audio: hit, mimeType: 'audio/mpeg' });
      }

      const limit = await deps.rateLimit.hit(
        `speech:${req.auth?.userId}`,
        SPEECH_LIMITS.perDay,
        DAY_MS,
        deps.now(),
      );
      if (!limit.allowed) throw new ApiError('RATE_LIMITED', 429, limit.retryAfterSeconds);

      let audio: string;
      try {
        audio = await deps.speech.synthesize({ text, lang });
      } catch (err) {
        if (err instanceof SpeechUnavailable) {
          // Never the text: it is someone's symptoms.
          deps.log.warn({ status: err.status, lang }, 'speech synthesis unavailable');
          throw new ApiError('SERVICE_TROUBLE', 503);
        }
        throw err;
      }
      remember(key, audio);
      return speechResponse.parse({ audio, mimeType: 'audio/mpeg' });
    });
  };
}
