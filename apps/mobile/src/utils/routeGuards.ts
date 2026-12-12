/**
 * Top-level Expo Router segments a Pharmacy account (role PHARMACY_OWNER) may open: its own tabs,
 * incoming order detail, the stock list review, settings, legal pages, auth/onboarding, and admin
 * traces (when isAdmin).
 * Everything else (family tabs, customer checkout/orders, scans, voice, reports, family circle)
 * belongs to family accounts and redirects back to the Pharmacy Dashboard.
 */
const PHARMACY_ALLOWED = new Set([
  '(auth)',
  '(pharmacy)',
  'pharmacy-order',
  'pharmacy-stock',
  'settings',
  'legal',
  'battery-setup',
  'admin',
]);

/** True when a PHARMACY_OWNER may remain on the given Expo Router segments. */
export function isPharmacyRouteAllowed(segments: readonly string[]): boolean {
  const first = segments[0];
  if (first === undefined) return true;
  return PHARMACY_ALLOWED.has(first);
}

/** True when the floating TabBar should be hidden because the active route is a hidden tab (e.g. subscription). */
export function shouldHideTabBar(options: { tabBarHidden?: boolean } | undefined): boolean {
  return Boolean(options?.tabBarHidden);
}
