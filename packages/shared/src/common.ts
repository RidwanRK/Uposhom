import { z } from 'zod';

/** Error body returned by every non-2xx response. `code` is a stable machine string, never shown raw. */
export const apiErrorBody = z.object({
  success: z.literal(false).optional(),
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
    retryAfterSeconds: z.number().optional(),
    /** e.g. NEEDS_MANUAL_INPUT: [{ index, reasons }] (docs/domain-api.md). */
    details: z.unknown().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorBody>;

/** Codes the server maps Applink status codes to (design.md 6.11). */
export const authErrorCodes = [
  'NUMBER_NOT_ACCEPTED', // E1317
  'NUMBER_BLOCKED', // E1342
  'NOT_ON_TEST_LIST', // E1343
  'SERVICE_TROUBLE', // E1603, E1601, E1856
  'RATE_LIMITED',
  'OTP_WRONG', // E1850 (retry on the same session)
  'OTP_EXPIRED', // E1851, E1855 (ask for a new code)
  'ACCOUNT_EXISTS_FAMILY', // sign-up: the number already holds a family account
  'ACCOUNT_EXISTS_PHARMACY', // sign-up: the number already holds a pharmacy account
  'NO_ACCOUNT', // password reset for a number with no account
  'WRONG_CREDENTIALS', // sign-in: wrong number or password (never says which)
  'ACCOUNT_LOCKED', // too many wrong passwords: wait retryAfterSeconds
  'PASSWORD_NOT_SET', // an account from before passwords: set one through the reset flow
  'WEAK_PASSWORD', // shorter than PASSWORD_MIN_LENGTH
] as const;
export type AuthErrorCode = (typeof authErrorCodes)[number];

export const mealRelation = z.enum([
  'AC',
  'PC',
  'WITH_MEAL',
  'NONE',
  'BEFORE_SLEEP',
  'AFTER_WAKING',
]);
export type MealRelation = z.infer<typeof mealRelation>;

/** A clock time in Asia/Dhaka, 'HH:mm' on the 24 hour clock. */
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const circleTier = z.enum(['FREE', 'PREMIUM']);
export type CircleTier = z.infer<typeof circleTier>;

export const linkRole = z.enum(['ADMIN', 'CAREGIVER', 'VIEWER']);
export type LinkRole = z.infer<typeof linkRole>;

export const okResponse = z.object({ success: z.boolean() });
