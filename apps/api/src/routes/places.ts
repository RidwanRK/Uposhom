import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  placeAutocompleteBody,
  placeAutocompleteResponse,
  placeLocationBody,
  placeLocationResponse,
} from '@uposhom/shared';
import { ApiError } from '../errors.js';
import { PlacesUnavailable, type PlacesClient } from '../places/google.js';
import type { RateLimitStore } from '../stores/types.js';
import { useApiErrors } from './billing.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Per account per day. Typing makes a handful of suggestion calls per search, so 300 is about 40
 * searches; each pick is one billed location call. Generous for a person, and a ceiling on what one
 * stolen token can spend. The project-wide cap belongs in Google Cloud's quota page.
 */
export const PLACES_LIMITS = { autocompletePerDay: 300, locationPerDay: 40 } as const;

/** Same rule as the feature routes: anything but English means Bangla. */
const langOf = (req: FastifyRequest): 'bn' | 'en' => {
  const first = req.headers['accept-language']?.split(',')[0]?.trim().toLowerCase() ?? '';
  return first === 'en' || first.startsWith('en-') ? 'en' : 'bn';
};

/**
 * POST /api/v1/places/autocomplete and /location: place search for the map picker, through
 * Google Places. Without a key (GOOGLE_PLACES_API_KEY unset) both answer SERVICE_TROUBLE and the
 * app's picker falls back to moving the map by hand.
 */
export function placesRoutes(deps: {
  places: PlacesClient | undefined;
  rateLimit: RateLimitStore;
  now: () => Date;
  log: { warn: (obj: object, msg: string) => void };
}) {
  return async function register(app: FastifyInstance): Promise<void> {
    useApiErrors(app);
    app.addHook('preHandler', app.authenticate);

    const limit = async (key: string, max: number) => {
      const hit = await deps.rateLimit.hit(key, max, DAY_MS, deps.now());
      if (!hit.allowed) throw new ApiError('RATE_LIMITED', 429, hit.retryAfterSeconds);
    };

    const google = async <T>(fn: (p: PlacesClient) => Promise<T>): Promise<T> => {
      if (!deps.places) throw new ApiError('SERVICE_TROUBLE', 503);
      try {
        return await fn(deps.places);
      } catch (err) {
        if (err instanceof PlacesUnavailable) {
          // Never the query or the place: they can be someone's home.
          deps.log.warn({ status: err.status }, 'places search unavailable');
          throw new ApiError('SERVICE_TROUBLE', 503);
        }
        throw err;
      }
    };

    app.post('/autocomplete', async (req) => {
      const body = placeAutocompleteBody.safeParse(req.body);
      if (!body.success) throw new ApiError('INVALID_INPUT', 400);
      await limit(`places:ac:${req.auth?.userId}`, PLACES_LIMITS.autocompletePerDay);
      const suggestions = await google((p) => p.autocomplete({ ...body.data, lang: langOf(req) }));
      return placeAutocompleteResponse.parse({ suggestions });
    });

    app.post('/location', async (req) => {
      const body = placeLocationBody.safeParse(req.body);
      if (!body.success) throw new ApiError('INVALID_INPUT', 400);
      await limit(`places:loc:${req.auth?.userId}`, PLACES_LIMITS.locationPerDay);
      const point = await google((p) => p.location({ ...body.data, lang: langOf(req) }));
      if (!point) throw new ApiError('NOT_FOUND', 404);
      return placeLocationResponse.parse(point);
    });
  };
}
