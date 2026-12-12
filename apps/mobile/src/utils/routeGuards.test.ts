import { describe, expect, it } from 'vitest';
import { isPharmacyRouteAllowed, shouldHideTabBar } from './routeGuards';

describe('isPharmacyRouteAllowed', () => {
  it('allows pharmacy tabs, order detail, settings, legal, auth and admin traces', () => {
    expect(isPharmacyRouteAllowed([])).toBe(true);
    expect(isPharmacyRouteAllowed(['(pharmacy)', 'dashboard'])).toBe(true);
    expect(isPharmacyRouteAllowed(['(pharmacy)', 'orders'])).toBe(true);
    expect(isPharmacyRouteAllowed(['(pharmacy)', 'stock'])).toBe(true);
    expect(isPharmacyRouteAllowed(['(pharmacy)', 'profile'])).toBe(true);
    expect(isPharmacyRouteAllowed(['(pharmacy)', 'subscription'])).toBe(true);
    expect(isPharmacyRouteAllowed(['pharmacy-order', 'ord_123'])).toBe(true);
    expect(isPharmacyRouteAllowed(['pharmacy-stock', 'review'])).toBe(true);
    expect(isPharmacyRouteAllowed(['settings'])).toBe(true);
    expect(isPharmacyRouteAllowed(['legal', 'privacy'])).toBe(true);
    expect(isPharmacyRouteAllowed(['(auth)', 'permissions'])).toBe(true);
    expect(isPharmacyRouteAllowed(['admin', 'traces'])).toBe(true);
  });

  it('blocks family-only routes and customer order routes', () => {
    expect(isPharmacyRouteAllowed(['(tabs)'])).toBe(false);
    expect(isPharmacyRouteAllowed(['(tabs)', 'explore'])).toBe(false);
    expect(isPharmacyRouteAllowed(['order', 'checkout'])).toBe(false);
    expect(isPharmacyRouteAllowed(['orders', 'ord_123'])).toBe(false);
    expect(isPharmacyRouteAllowed(['alerts'])).toBe(false);
    expect(isPharmacyRouteAllowed(['scan'])).toBe(false);
    expect(isPharmacyRouteAllowed(['voice'])).toBe(false);
    expect(isPharmacyRouteAllowed(['symptoms'])).toBe(false);
    expect(isPharmacyRouteAllowed(['family'])).toBe(false);
    expect(isPharmacyRouteAllowed(['premium'])).toBe(false);
  });

  it('hides TabBar when the active tab has tabBarHidden=true', () => {
    expect(shouldHideTabBar({ tabBarHidden: true })).toBe(true);
    expect(shouldHideTabBar({ tabBarHidden: false })).toBe(false);
    expect(shouldHideTabBar(undefined)).toBe(false);
  });
});
