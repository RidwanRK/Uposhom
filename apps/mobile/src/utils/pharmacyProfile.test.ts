import { describe, expect, it } from 'vitest';
import type { StoreProfile } from '@uposhom/shared';
import {
  EMPTY_PROFILE_DRAFT,
  draftFromProfile,
  filterStockRows,
  setupActionTarget,
  syncProfileDraft,
  toProfilePayload,
} from './pharmacyProfile';

const SERVER_PROFILE: StoreProfile = {
  name: 'Shanti Pharmacy',
  address: 'Road 2, Mirpur 10',
  phone: '01744444444',
  openingHours: '9am - 11pm',
  lat: 23.8069,
  lng: 90.3687,
  isPartner: false,
  priorityListing: false,
};

describe('pharmacy store profile draft sync', () => {
  it('hydrates from server data on initial load when clean', () => {
    const synced = syncProfileDraft(EMPTY_PROFILE_DRAFT, false, SERVER_PROFILE);
    expect(synced).toEqual({
      name: 'Shanti Pharmacy',
      address: 'Road 2, Mirpur 10',
      phone: '01744444444',
      hours: '9am - 11pm',
      pin: { lat: 23.8069, lng: 90.3687 },
    });
  });

  it('preserves unsaved text edits and newly picked pin when a background refetch arrives', () => {
    const edited = {
      ...draftFromProfile(SERVER_PROFILE),
      address: 'House 12, Road 4, Mirpur 11',
      pin: { lat: 23.82, lng: 90.37 },
    };

    // Simulate AppState active -> queryClient.invalidateQueries() delivering server data
    const afterRefetch = syncProfileDraft(edited, true, SERVER_PROFILE);
    expect(afterRefetch).toBe(edited);
    expect(afterRefetch.address).toBe('House 12, Road 4, Mirpur 11');
    expect(afterRefetch.pin).toEqual({ lat: 23.82, lng: 90.37 });
  });

  it('syncs updated server data once dirty is cleared after saving', () => {
    const oldDraft = draftFromProfile(SERVER_PROFILE);
    const updatedServer: StoreProfile = {
      ...SERVER_PROFILE,
      name: 'Shanti Model Pharmacy',
      lat: null,
      lng: null,
    };

    const afterSave = syncProfileDraft(oldDraft, false, updatedServer);
    expect(afterSave.name).toBe('Shanti Model Pharmacy');
    expect(afterSave.pin).toBeNull();
  });

  it('builds a trimmed StoreProfile payload and converts Bangla phone digits to Latin', () => {
    expect(
      toProfilePayload({
        name: '  Shanti Pharmacy  ',
        address: ' Mirpur 10 ',
        phone: ' ০১৭৪৪৪৪৪৪৪৪ ',
        hours: ' 9am - 11pm ',
        pin: { lat: 23.81, lng: 90.36 },
      }),
    ).toEqual({
      name: 'Shanti Pharmacy',
      address: 'Mirpur 10',
      phone: '01744444444',
      openingHours: '9am - 11pm',
      lat: 23.81,
      lng: 90.36,
    });
  });

  it('routes Dashboard Setup CTA to Stock when only the 5-medicine stock check is missing', () => {
    const stockItem = (id: string, status: 'IN_STOCK' | 'OUT_OF_STOCK') => ({
      drugId: id,
      nameEn: id,
      nameBn: id,
      strength: '10mg',
      status,
    });

    // Missing profile field -> profile
    expect(
      setupActionTarget({ profile: { ...SERVER_PROFILE, lat: null }, stock: [] }),
    ).toEqual({ route: '/(pharmacy)/profile', isStockOnly: false });

    // Profile complete, <5 in-stock medicines -> stock
    expect(
      setupActionTarget({
        profile: SERVER_PROFILE,
        stock: [stockItem('a', 'IN_STOCK'), stockItem('b', 'OUT_OF_STOCK')],
      }),
    ).toEqual({ route: '/(pharmacy)/stock', isStockOnly: true });

    // Profile complete + 5 in-stock medicines -> null (setup complete)
    expect(
      setupActionTarget({
        profile: SERVER_PROFILE,
        stock: ['a', 'b', 'c', 'd', 'e'].map((id) => stockItem(id, 'IN_STOCK')),
      }),
    ).toBeNull();
  });

  it('filters stock rows by status and English/Bangla query', () => {
    const stock = [
      { drugId: '1', nameEn: 'Napa 500', nameBn: 'নাপা ৫০০', status: 'IN_STOCK' as const },
      { drugId: '2', nameEn: 'Seclo 20', nameBn: 'সেকলো ২০', status: 'OUT_OF_STOCK' as const },
      { drugId: '3', nameEn: 'Napa Extra', nameBn: 'নাপা এক্সট্রা', status: 'OUT_OF_STOCK' as const },
    ];

    expect(filterStockRows(stock, '', 'ALL')).toHaveLength(3);
    expect(filterStockRows(stock, '', 'IN_STOCK').map((r) => r.drugId)).toEqual(['1']);
    expect(filterStockRows(stock, '', 'OUT_OF_STOCK').map((r) => r.drugId)).toEqual(['2', '3']);
    expect(filterStockRows(stock, 'napa', 'OUT_OF_STOCK').map((r) => r.drugId)).toEqual(['3']);
    expect(filterStockRows(stock, 'সেকলো', 'ALL').map((r) => r.drugId)).toEqual(['2']);
  });
});
