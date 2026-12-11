import type { PlaceSuggestion } from '@uposhom/shared';

/**
 * Google Places API (New), for the app's map-picker search. Only two calls, each asking for the
 * fewest fields so they stay in the cheapest tier:
 *
 *   places:autocomplete   suggestions while typing; free when the session ends in a details call
 *   places/{id}           the chosen place's location only (Place Details Essentials)
 *
 * Search is limited to Bangladesh and leans towards where the map is.
 */
export interface PlacesClient {
  autocomplete(input: {
    q: string;
    session: string;
    lang: 'bn' | 'en';
    near?: { lat: number; lng: number } | undefined;
  }): Promise<PlaceSuggestion[]>;
  /** Null when Google has no location for the place (an expired or unknown id). */
  location(input: {
    placeId: string;
    session: string;
    lang: 'bn' | 'en';
  }): Promise<{ lat: number; lng: number } | null>;
}

/** Google failed, timed out or refused the key. The route answers SERVICE_TROUBLE. */
export class PlacesUnavailable extends Error {
  constructor(readonly status: number | 'timeout' | 'network') {
    super(`places unavailable: ${status}`);
    this.name = 'PlacesUnavailable';
  }
}

const BASE = 'https://places.googleapis.com/v1';
/** How far the "near the map" preference reaches: most of a city. */
const BIAS_RADIUS_M = 30_000;

interface AutocompleteJson {
  suggestions?: {
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
    };
  }[];
}

interface DetailsJson {
  location?: { latitude?: number; longitude?: number };
}

export function createGooglePlaces(opts: {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): PlacesClient {
  const fetchImpl = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 5000;

  async function call(url: string, init: RequestInit, fieldMask: string): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          'X-Goog-Api-Key': opts.apiKey,
          'X-Goog-FieldMask': fieldMask,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const name = (err as { name?: string }).name;
      throw new PlacesUnavailable(name === 'TimeoutError' ? 'timeout' : 'network');
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new PlacesUnavailable(res.status);
    return res.json();
  }

  return {
    async autocomplete({ q, session, lang, near }) {
      const json = (await call(
        `${BASE}/places:autocomplete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: q,
            sessionToken: session,
            languageCode: lang,
            regionCode: 'bd',
            includedRegionCodes: ['bd'],
            ...(near
              ? {
                  locationBias: {
                    circle: {
                      center: { latitude: near.lat, longitude: near.lng },
                      radius: BIAS_RADIUS_M,
                    },
                  },
                }
              : {}),
          }),
        },
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat',
      )) as AutocompleteJson | null;
      const out: PlaceSuggestion[] = [];
      for (const s of json?.suggestions ?? []) {
        const p = s.placePrediction;
        const main = p?.structuredFormat?.mainText?.text ?? p?.text?.text;
        if (!p?.placeId || !main) continue;
        out.push({
          placeId: p.placeId,
          main,
          secondary: p.structuredFormat?.secondaryText?.text ?? '',
        });
      }
      return out;
    },

    async location({ placeId, session, lang }) {
      const qs = new URLSearchParams({ sessionToken: session, languageCode: lang });
      const json = (await call(
        `${BASE}/places/${encodeURIComponent(placeId)}?${qs.toString()}`,
        { method: 'GET' },
        'location',
      )) as DetailsJson | null;
      const lat = json?.location?.latitude;
      const lng = json?.location?.longitude;
      return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;
    },
  };
}
