import { EMAIL_MAX_LENGTH } from '@uposhom/shared';

/**
 * Trimmed and lower-cased, as the server stores it, or null when it is clearly not an address.
 * The server checks again; this only saves a round trip for an obvious typo.
 */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** rahim.uddin@gmail.com -> ra***@gmail.com, for display only. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return email;
  const local = email.slice(0, at);
  return `${local.slice(0, Math.min(2, local.length))}***${email.slice(at)}`;
}
