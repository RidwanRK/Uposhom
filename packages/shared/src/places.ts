import { z } from 'zod';

/**
 * Place search for the map picker (delivery spot, store pin). The server asks Google Places on the
 * app's behalf, so the key never ships in the app. Both calls are POST so the typed address never
 * lands in a URL, and with it in a log line.
 *
 * One search is a session: every autocomplete call while the user types and the final location call
 * carry the same token, which Google bills as one Place Details call (the suggestions are free).
 * The app makes a new token after each pick.
 */

/** Random letters, digits, '-' and '_' (a UUID fits). */
export const placeSession = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

export const placeAutocompleteBody = z.object({
  q: z.string().trim().min(2).max(100),
  session: placeSession,
  /** Where the map is now: nearer suggestions come first. */
  near: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
});
export type PlaceAutocompleteBody = z.infer<typeof placeAutocompleteBody>;

export const placeSuggestion = z.object({
  placeId: z.string(),
  /** The place's name or the street, e.g. "Dhanmondi 27". */
  main: z.string(),
  /** The area it is in, e.g. "Dhaka". May be empty. */
  secondary: z.string(),
});
export type PlaceSuggestion = z.infer<typeof placeSuggestion>;
export const placeAutocompleteResponse = z.object({ suggestions: z.array(placeSuggestion) });

export const placeLocationBody = z.object({
  placeId: z.string().regex(/^[A-Za-z0-9_-]{1,512}$/),
  session: placeSession,
});
export type PlaceLocationBody = z.infer<typeof placeLocationBody>;
export const placeLocationResponse = z.object({ lat: z.number(), lng: z.number() });
