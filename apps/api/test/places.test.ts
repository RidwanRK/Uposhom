import { describe, expect, it, vi } from 'vitest';
import { createGooglePlaces, PlacesUnavailable, type PlacesClient } from '../src/places/google.js';
import { PLACES_LIMITS } from '../src/routes/places.js';
import { harness } from './platform.js';

const SESSION = '3f2b8c1e-7a4d-4c55-9e61-0b2d7f9a1c34';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Google Places client', () => {
  it('asks for Bangladesh only, near the map, in the app language, and maps the suggestions', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
      json({
        suggestions: [
          {
            placePrediction: {
              placeId: 'ChIJabc',
              text: { text: 'Dhanmondi 27, Dhaka' },
              structuredFormat: {
                mainText: { text: 'Dhanmondi 27' },
                secondaryText: { text: 'Dhaka' },
              },
            },
          },
          { placePrediction: { placeId: 'ChIJxyz', text: { text: 'Mirpur 10' } } },
          { queryPrediction: { text: { text: 'pharmacy near me' } } }, // not a place: dropped
        ],
      }),
    );
    const places = createGooglePlaces({
      apiKey: 'test-key',
      fetch: fetch as typeof globalThis.fetch,
    });
    const out = await places.autocomplete({
      q: 'dhanmondi',
      session: SESSION,
      lang: 'bn',
      near: { lat: 23.75, lng: 90.37 },
    });

    expect(out).toEqual([
      { placeId: 'ChIJabc', main: 'Dhanmondi 27', secondary: 'Dhaka' },
      { placeId: 'ChIJxyz', main: 'Mirpur 10', secondary: '' },
    ]);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://places.googleapis.com/v1/places:autocomplete');
    const headers = init!.headers as Record<string, string>;
    expect(headers['X-Goog-Api-Key']).toBe('test-key');
    expect(headers['X-Goog-FieldMask']).toContain('suggestions.placePrediction.placeId');
    expect(JSON.parse(init!.body as string)).toEqual({
      input: 'dhanmondi',
      sessionToken: SESSION,
      languageCode: 'bn',
      regionCode: 'bd',
      includedRegionCodes: ['bd'],
      locationBias: {
        circle: { center: { latitude: 23.75, longitude: 90.37 }, radius: 30_000 },
      },
    });
  });

  it('asks only for the location field, with the session token, so the pick bills as Essentials', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
      json({ location: { latitude: 23.7465, longitude: 90.376 } }),
    );
    const places = createGooglePlaces({ apiKey: 'k', fetch: fetch as typeof globalThis.fetch });
    expect(await places.location({ placeId: 'ChIJabc', session: SESSION, lang: 'en' })).toEqual({
      lat: 23.7465,
      lng: 90.376,
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(
      `https://places.googleapis.com/v1/places/ChIJabc?sessionToken=${SESSION}&languageCode=en`,
    );
    expect((init!.headers as Record<string, string>)['X-Goog-FieldMask']).toBe('location');
  });

  it('an unknown place is null; a refused key or an outage is PlacesUnavailable', async () => {
    const notFound = createGooglePlaces({
      apiKey: 'k',
      fetch: (async () => json({ error: {} }, 404)) as typeof fetch,
    });
    expect(await notFound.location({ placeId: 'gone', session: SESSION, lang: 'bn' })).toBeNull();

    const refused = createGooglePlaces({
      apiKey: 'k',
      fetch: (async () => json({ error: {} }, 403)) as typeof fetch,
    });
    await expect(
      refused.autocomplete({ q: 'mirpur', session: SESSION, lang: 'bn' }),
    ).rejects.toBeInstanceOf(PlacesUnavailable);

    const down = createGooglePlaces({
      apiKey: 'k',
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });
    await expect(
      down.autocomplete({ q: 'mirpur', session: SESSION, lang: 'bn' }),
    ).rejects.toMatchObject({ status: 'network' });
  });
});

function fakePlaces(over: Partial<PlacesClient> = {}): PlacesClient & {
  autocomplete: ReturnType<typeof vi.fn>;
  location: ReturnType<typeof vi.fn>;
} {
  return {
    autocomplete: vi.fn(async () => [
      { placeId: 'ChIJabc', main: 'Dhanmondi 27', secondary: 'Dhaka' },
    ]),
    location: vi.fn(async () => ({ lat: 23.7465, lng: 90.376 })),
    ...over,
  } as never;
}

describe('POST /api/v1/places', () => {
  it('needs a signed-in user', async () => {
    const h = await harness({ places: fakePlaces() });
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/v1/places/autocomplete',
      payload: { q: 'dhanmondi', session: SESSION },
    });
    expect(res.statusCode).toBe(401);
    await h.app.close();
  });

  it('suggests places in the app language, then gives the chosen one’s point', async () => {
    const places = fakePlaces();
    const h = await harness({ places });
    const user = await h.addUser();
    const headers = { ...(await h.bearer(user)), 'accept-language': 'en' };

    const ac = await h.app.inject({
      method: 'POST',
      url: '/api/v1/places/autocomplete',
      headers,
      payload: { q: '  dhanmondi ', session: SESSION, near: { lat: 23.75, lng: 90.37 } },
    });
    expect(ac.statusCode).toBe(200);
    expect(ac.json()).toEqual({
      suggestions: [{ placeId: 'ChIJabc', main: 'Dhanmondi 27', secondary: 'Dhaka' }],
    });
    expect(places.autocomplete).toHaveBeenCalledWith({
      q: 'dhanmondi',
      session: SESSION,
      near: { lat: 23.75, lng: 90.37 },
      lang: 'en',
    });
    expect(ac.headers['cache-control']).toBe('no-store');

    const loc = await h.api(user, 'POST', '/places/location', {
      placeId: 'ChIJabc',
      session: SESSION,
    });
    expect(loc.statusCode).toBe(200);
    expect(loc.json()).toEqual({ lat: 23.7465, lng: 90.376 });
    expect(places.location).toHaveBeenCalledWith({
      placeId: 'ChIJabc',
      session: SESSION,
      lang: 'bn', // no Accept-Language: Bangla
    });
    await h.app.close();
  });

  it('a Pharmacy account may search too (the store-pin picker)', async () => {
    const h = await harness({ places: fakePlaces() });
    const shop = await h.addUser('tel:8801711111111', {
      msisdn: '8801711111111',
      accountType: 'PHARMACY',
    });
    const res = await h.api(shop, 'POST', '/places/autocomplete', {
      q: 'mirpur',
      session: SESSION,
    });
    expect(res.statusCode).toBe(200);
    await h.app.close();
  });

  it.each([
    ['a one-letter query', { q: 'd', session: SESSION }],
    ['no session', { q: 'dhanmondi' }],
    ['a session with odd characters', { q: 'dhanmondi', session: '../../../etc/passwd' }],
    ['a point off the globe', { q: 'dhanmondi', session: SESSION, near: { lat: 200, lng: 0 } }],
  ])('refuses %s', async (_name, payload) => {
    const places = fakePlaces();
    const h = await harness({ places });
    const user = await h.addUser();
    const res = await h.api(user, 'POST', '/places/autocomplete', payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_INPUT');
    expect(places.autocomplete).not.toHaveBeenCalled();
    await h.app.close();
  });

  it('refuses a place id that could change the Google URL', async () => {
    const places = fakePlaces();
    const h = await harness({ places });
    const user = await h.addUser();
    const res = await h.api(user, 'POST', '/places/location', {
      placeId: 'ChIJ/../../x?key=y',
      session: SESSION,
    });
    expect(res.statusCode).toBe(400);
    expect(places.location).not.toHaveBeenCalled();
    await h.app.close();
  });

  it('an unknown place is NOT_FOUND', async () => {
    const h = await harness({ places: fakePlaces({ location: async () => null }) });
    const user = await h.addUser();
    const res = await h.api(user, 'POST', '/places/location', {
      placeId: 'gone',
      session: SESSION,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    await h.app.close();
  });

  it('without a key, or when Google fails, answers SERVICE_TROUBLE and logs neither query nor place', async () => {
    const lines: string[] = [];
    const logStream = { write: (c: string) => void lines.push(c) };

    const noKey = await harness();
    const u1 = await noKey.addUser();
    const r1 = await noKey.api(u1, 'POST', '/places/autocomplete', {
      q: 'house 12 road 5',
      session: SESSION,
    });
    expect(r1.statusCode).toBe(503);
    expect(r1.json().error.code).toBe('SERVICE_TROUBLE');
    await noKey.app.close();

    const down = await harness({
      logStream,
      places: fakePlaces({
        autocomplete: async () => {
          throw new PlacesUnavailable(403);
        },
      }),
    });
    const u2 = await down.addUser();
    const r2 = await down.api(u2, 'POST', '/places/autocomplete', {
      q: 'house 12 road 5',
      session: SESSION,
    });
    expect(r2.statusCode).toBe(503);
    expect(r2.json().error.code).toBe('SERVICE_TROUBLE');
    const log = lines.join('');
    expect(log).toContain('places search unavailable');
    expect(log).not.toContain('house 12');
    expect(log).not.toContain(SESSION);
    await down.app.close();
  });

  it('caps picks per account per day, and the cap is per account', async () => {
    const places = fakePlaces();
    const h = await harness({ places });
    const user = await h.addUser();
    const other = await h.addUser('tel:8801711111111', { msisdn: '8801711111111' });
    const pick = (u: typeof user) =>
      h.api(u, 'POST', '/places/location', { placeId: 'ChIJabc', session: SESSION });

    for (let i = 0; i < PLACES_LIMITS.locationPerDay; i++)
      expect((await pick(user)).statusCode).toBe(200);
    const over = await pick(user);
    expect(over.statusCode).toBe(429);
    expect(over.json().error.code).toBe('RATE_LIMITED');
    expect(over.json().error.retryAfterSeconds).toBeGreaterThan(0);
    expect((await pick(other)).statusCode).toBe(200);

    h.clock.now = new Date(h.clock.now.getTime() + 24 * 60 * 60 * 1000 + 1000);
    expect((await pick(user)).statusCode).toBe(200);
    await h.app.close();
  });
});
