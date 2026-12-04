import { EMAIL_MAX_LENGTH } from '@uposhom/shared';

/**
 * One address, one form: trimmed and lower-cased, so Rahim@Gmail.com and rahim@gmail.com are the
 * same account. Deliberately plain: a code is mailed to it before anything is created, so the
 * mailbox itself is the real check. Returns null for anything that is clearly not an address.
 */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH) return null;
  // local@domain.tld, no spaces, one @, a dot in the domain.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

/** rahim.uddin@gmail.com -> ra***@gmail.com, for the "code sent to" line. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  const local = email.slice(0, at);
  return `${local.slice(0, Math.min(2, local.length))}***${email.slice(at)}`;
}
