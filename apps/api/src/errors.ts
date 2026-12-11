/**
 * One error type for every route: a stable machine code (never a raw Applink status code), the
 * HTTP status, and an optional retry hint. The app maps `code` to a Bangla message.
 */
export type ApiErrorCode =
  // auth and OTP (packages/shared authErrorCodes plus a few more)
  | 'NUMBER_NOT_ACCEPTED'
  | 'NUMBER_BLOCKED'
  | 'NOT_ON_TEST_LIST'
  | 'SERVICE_TROUBLE'
  | 'RATE_LIMITED'
  | 'OTP_WRONG'
  | 'OTP_EXPIRED'
  | 'INVALID_INPUT'
  | 'INVALID_REFRESH'
  | 'UNAUTHENTICATED'
  | 'STEP_UP_REQUIRED'
  // accounts and passwords
  | 'ACCOUNT_EXISTS_FAMILY'
  | 'ACCOUNT_EXISTS_PHARMACY'
  | 'NO_ACCOUNT'
  | 'WRONG_CREDENTIALS'
  | 'ACCOUNT_LOCKED'
  | 'PASSWORD_NOT_SET'
  | 'WEAK_PASSWORD'
  | 'INVALID_EMAIL'
  // the account has no email (made before email sign-in), so no code can be sent to it
  | 'EMAIL_REQUIRED'
  // Premium number: the account already has a different one / another account holds this one
  | 'PHONE_MISMATCH'
  | 'PHONE_IN_USE'
  // pay-per-use: the account has no number, so the payment must name the phone to charge
  | 'PHONE_REQUIRED'
  // billing
  | 'CONSENT_REQUIRED'
  | 'NOT_REGISTERED'
  | 'INSUFFICIENT_BALANCE'
  | 'CHARGE_NOT_FOUND'
  | 'CHARGE_NOT_PAYABLE'
  | 'QUOTA_EXCEEDED'
  | 'PAYMENT_UNAVAILABLE'
  | 'FORBIDDEN'
  | 'NOT_FOUND';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly httpStatus: number;
  readonly retryAfterSeconds?: number;

  constructor(code: ApiErrorCode, httpStatus: number, retryAfterSeconds?: number) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.httpStatus = httpStatus;
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = retryAfterSeconds;
  }
}
