import { z } from 'zod';
import { drugBrand } from './drugs.js';

export const stockStatus = z.enum(['IN_STOCK', 'OUT_OF_STOCK']);
export type StockStatus = z.infer<typeof stockStatus>;

export const nearbyPharmacy = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string(),
  distanceKm: z.number().nullable().optional(),
  phone: z.string(),
  isPartner: z.boolean(),
  /** Stock for the searched drug, as last set by the owner (not a live feed). */
  stockStatus: stockStatus.optional(),
  stockUpdatedAt: z.string().optional(),
});
export type NearbyPharmacy = z.infer<typeof nearbyPharmacy>;
export const pharmaciesResponse = z.object({ pharmacies: z.array(nearbyPharmacy) });

export const stockRow = z.object({
  drugId: z.string(),
  nameEn: z.string(),
  nameBn: z.string(),
  strength: z.string(),
  status: stockStatus,
  updatedAt: z.string().optional(),
});
export type StockRow = z.infer<typeof stockRow>;

export const storeProfile = z.object({
  name: z.string(),
  address: z.string(),
  phone: z.string(),
  openingHours: z.string(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  isPartner: z.boolean().optional(),
  priorityListing: z.boolean().optional(),
});
export type StoreProfile = z.infer<typeof storeProfile>;

/** One call for the owner's store profile and stock list. */
export const myPharmacyResponse = z.object({ profile: storeProfile, stock: z.array(stockRow) });
export type MyPharmacyResponse = z.infer<typeof myPharmacyResponse>;
export const setStockBody = z.object({ status: stockStatus });

/**
 * One line of an uploaded file or a scanned list, checked against the medicine catalogue:
 * VERIFIED (one medicine fits exactly), CHECK (the owner picks from `suggestions`) or NOT_FOUND.
 * Nothing is saved until the owner confirms the list with PUT /pharmacies/me/stock.
 */
export const stockMatch = z.object({
  /** The line as it was read, shown beside the medicine so the owner can compare. */
  input: z.string(),
  result: z.enum(['VERIFIED', 'CHECK', 'NOT_FOUND']),
  drug: drugBrand.nullable(),
  suggestions: z.array(drugBrand),
  /** Out of stock when the file says the quantity is 0. */
  status: stockStatus,
});
export type StockMatch = z.infer<typeof stockMatch>;
/** `truncated`: the file had more rows than one upload takes, and the rest was left out. */
export const stockMatchResponse = z.object({
  matches: z.array(stockMatch),
  truncated: z.boolean(),
});
export type StockMatchResponse = z.infer<typeof stockMatchResponse>;

export const MAX_STOCK_ITEMS = 2000;
/** Adds or updates these medicines; the rest of the store's list stays as it is. */
export const setStockManyBody = z.object({
  items: z
    .array(z.object({ drugId: z.string().min(1).max(100), status: stockStatus }))
    .min(1)
    .max(MAX_STOCK_ITEMS),
});
export type SetStockManyBody = z.infer<typeof setStockManyBody>;
export const setStockManyResponse = z.object({ saved: z.number().int() });
