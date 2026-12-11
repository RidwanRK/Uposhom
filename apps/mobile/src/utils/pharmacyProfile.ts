import type { MyPharmacyResponse, StockStatus, StoreProfile } from '@uposhom/shared';
import { toLatinDigits } from './bangla';

export interface ProfileDraft {
  name: string;
  address: string;
  phone: string;
  hours: string;
  pin: { lat: number; lng: number } | null;
}

export const EMPTY_PROFILE_DRAFT: ProfileDraft = {
  name: '',
  address: '',
  phone: '',
  hours: '',
  pin: null,
};

/** Converts a server StoreProfile into local form state. */
export function draftFromProfile(profile: StoreProfile): ProfileDraft {
  return {
    name: profile.name,
    address: profile.address,
    phone: profile.phone,
    hours: profile.openingHours,
    pin: profile.lat != null && profile.lng != null ? { lat: profile.lat, lng: profile.lng } : null,
  };
}

/**
 * Syncs server profile data into the form ONLY when the user has no unsaved edits (`!dirty`).
 * Prevents background refetches (e.g. AppState resume invalidating queries) from wiping out
 * fields the owner is currently editing or a map pin they just selected.
 */
export function syncProfileDraft(
  current: ProfileDraft,
  dirty: boolean,
  serverProfile: StoreProfile | undefined,
): ProfileDraft {
  if (!serverProfile || dirty) return current;
  return draftFromProfile(serverProfile);
}

/** Builds the PUT /pharmacies/me/profile request payload from local form state. */
export function toProfilePayload(draft: ProfileDraft): StoreProfile {
  return {
    name: draft.name.trim(),
    address: draft.address.trim(),
    phone: toLatinDigits(draft.phone).trim(),
    openingHours: draft.hours.trim(),
    lat: draft.pin?.lat ?? null,
    lng: draft.pin?.lng ?? null,
  };
}

/**
 * Decides where the Dashboard Setup CTA should route: to Profile when any store detail is missing,
 * or directly to Stock when the profile is complete and only the 5-medicine stock check remains.
 */
export function setupActionTarget(
  me: MyPharmacyResponse,
): { route: '/(pharmacy)/profile' | '/(pharmacy)/stock'; isStockOnly: boolean } | null {
  const p = me.profile;
  const profileComplete =
    !!p.name.trim() &&
    !!p.address.trim() &&
    !!p.phone.trim() &&
    p.lat != null &&
    p.lng != null &&
    !!p.openingHours.trim();
  const stockComplete = me.stock.filter((s) => s.status === 'IN_STOCK').length >= 5;
  if (profileComplete && stockComplete) return null;
  if (profileComplete && !stockComplete) {
    return { route: '/(pharmacy)/stock', isStockOnly: true };
  }
  return { route: '/(pharmacy)/profile', isStockOnly: false };
}

export type StockFilter = 'ALL' | StockStatus;

/** Filters the store's stock rows by search query (English or Bangla) and stock status. */
export function filterStockRows<T extends { nameEn: string; nameBn: string; status: StockStatus }>(
  stock: readonly T[],
  query: string,
  filter: StockFilter,
): T[] {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  return stock.filter((r) => {
    if (filter !== 'ALL' && r.status !== filter) return false;
    if (!trimmed) return true;
    return r.nameEn.toLowerCase().includes(lower) || r.nameBn.includes(trimmed);
  });
}
