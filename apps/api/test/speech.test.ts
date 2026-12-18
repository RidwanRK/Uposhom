import { describe, expect, it, vi } from 'vitest';
import { createGoogleSpeech, SpeechUnavailable, type SpeechClient } from '../src/speech/google.js';
import { SPEECH_LIMITS } from '../src/routes/speech.js';
import { harness } from './platform.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Google Cloud Text-to-Speech client', () => {
  it('asks for Bangla MP3 a little slow, with the chosen voice, and returns the audio', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
      json({ audioContent: 'SUQzBAAAAAA=' }),
    );
    const speech = createGoogleSpeech({
      apiKey: 'test-key',
      voices: { bn: 'bn-IN-Wavenet-A' },
      fetch: fetch as typeof globalThis.fetch,
    });
    expect(await speech.synthesize({ text: 'আপনার কি সমস্যা হচ্ছে?', lang: 'bn' })).toBe(
      'SUQzBAAAAAA=',
    );
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://texttospeech.googleapis.com/v1/text:synthesize');
    expect((init!.headers as Record<string, string>)['X-Goog-Api-Key']).toBe('test-key');
    expect(JSON.parse(init!.body as string)).toEqual({
      input: { text: 'আপনার কি সমস্যা হচ্ছে?' },
      voice: { languageCode: 'bn-IN', name: 'bn-IN-Wavenet-A' },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 0.9 },
    });
  });

  it('a refused key, an outage or an empty answer is SpeechUnavailable', async () => {
    const refused = createGoogleSpeech({
      apiKey: 'k',
      fetch: (async () => json({ error: {} }, 403)) as typeof fetch,
    });
    await expect(refused.synthesize({ text: 'হ্যালো', lang: 'bn' })).rejects.toBeInstanceOf(
      SpeechUnavailable,
    );
    const empty = createGoogleSpeech({ apiKey: 'k', fetch: (async () => json({})) as typeof fetch });
    await expect(empty.synthesize({ text: 'হ্যালো', lang: 'bn' })).rejects.toMatchObject({
      status: 'empty',
    });
    const down = createGoogleSpeech({
      apiKey: 'k',
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });
    await expect(down.synthesize({ text: 'হ্যালো', lang: 'bn' })).rejects.toMatchObject({
      status: 'network',
    });
  });
});

function fakeSpeech(): SpeechClient & { synthesize: ReturnType<typeof vi.fn> } {
  return { synthesize: vi.fn(async () => 'SUQzBAAAAAA=') } as never;
}

describe('POST /api/v1/speech/synthesize', () => {
  it('needs a signed-in user', async () => {
    const h = await harness({ speech: fakeSpeech() });
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/v1/speech/synthesize',
      payload: { text: 'হ্যালো', lang: 'bn' },
    });
    expect(res.statusCode).toBe(401);
    await h.app.close();
  });

  it('reads the text aloud, and serves a repeat from the cache', async () => {
    const speech = fakeSpeech();
    const h = await harness({ speech });
    const user = await h.addUser();
    const body = { text: '  আপনার কি সমস্যা হচ্ছে? ', lang: 'bn' };

    const first = await h.api(user, 'POST', '/speech/synthesize', body);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ audio: 'SUQzBAAAAAA=', mimeType: 'audio/mpeg' });
    expect(speech.synthesize).toHaveBeenCalledWith({ text: 'আপনার কি সমস্যা হচ্ছে?', lang: 'bn' });

    const again = await h.api(user, 'POST', '/speech/synthesize', body);
    expect(again.statusCode).toBe(200);
    expect(speech.synthesize).toHaveBeenCalledTimes(1);
    await h.app.close();
  });

  it.each([
    ['empty text', { text: '   ', lang: 'bn' }],
    ['text too long', { text: 'ক'.repeat(1501), lang: 'bn' }],
    ['an unknown language', { text: 'hello', lang: 'fr' }],
  ])('refuses %s', async (_name, payload) => {
    const speech = fakeSpeech();
    const h = await harness({ speech });
    const user = await h.addUser();
    const res = await h.api(user, 'POST', '/speech/synthesize', payload);
    expect(res.statusCode).toBe(400);
    expect(speech.synthesize).not.toHaveBeenCalled();
    await h.app.close();
  });

  it('answers SERVICE_TROUBLE without a key, or when Google is down', async () => {
    const none = await harness();
    const u1 = await none.addUser();
    const r1 = await none.api(u1, 'POST', '/speech/synthesize', { text: 'হ্যালো', lang: 'bn' });
    expect(r1.statusCode).toBe(503);
    expect(r1.json().error.code).toBe('SERVICE_TROUBLE');
    await none.app.close();

    const speech = fakeSpeech();
    speech.synthesize.mockRejectedValueOnce(new SpeechUnavailable(500));
    const h = await harness({ speech });
    const u2 = await h.addUser();
    const r2 = await h.api(u2, 'POST', '/speech/synthesize', { text: 'হ্যালো', lang: 'bn' });
    expect(r2.statusCode).toBe(503);
    await h.app.close();
  });

  it('limits what one account can ask Google for in a day', async () => {
    const speech = fakeSpeech();
    const h = await harness({ speech });
    const user = await h.addUser();
    for (let i = 0; i < SPEECH_LIMITS.perDay; i++) {
      const ok = await h.api(user, 'POST', '/speech/synthesize', { text: `প্রশ্ন ${i}`, lang: 'bn' });
      expect(ok.statusCode).toBe(200);
    }
    const over = await h.api(user, 'POST', '/speech/synthesize', { text: 'আরও একটি', lang: 'bn' });
    expect(over.statusCode).toBe(429);
    // Something already read is still served: it costs nothing.
    const cached = await h.api(user, 'POST', '/speech/synthesize', { text: 'প্রশ্ন 0', lang: 'bn' });
    expect(cached.statusCode).toBe(200);
    await h.app.close();
  });
});
