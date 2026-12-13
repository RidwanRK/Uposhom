/** The parts of a phone geocoder's answer used here (expo-location LocationGeocodedAddress). */
export interface GeocodedAddress {
  formattedAddress?: string | null;
  name?: string | null;
  streetNumber?: string | null;
  street?: string | null;
  district?: string | null;
  city?: string | null;
}

/** '8CQ2+RX', the code Google gives a spot without a street number: no help to a rider. */
const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}$/i;
const COUNTRY = /^(bangladesh|বাংলাদেশ)$/i;

/**
 * One line for the address box, from what the phone knows about a spot: the whole address when it
 * gives one, else its parts, without the country, plus codes or repeats. Empty when there is
 * nothing useful.
 */
export function addressLine(a: GeocodedAddress | undefined): string {
  if (!a) return '';
  const whole = a.formattedAddress?.trim();
  const parts = whole
    ? whole.split(',')
    : [a.name, a.streetNumber, a.street, a.district, a.city].map((p) => p ?? '');
  const seen = new Set<string>();
  return parts
    .map((p) => p.trim())
    .filter((p) => {
      const key = p.toLowerCase();
      if (!p || seen.has(key) || PLUS_CODE.test(p) || COUNTRY.test(p)) return false;
      seen.add(key);
      return true;
    })
    .join(', ');
}
