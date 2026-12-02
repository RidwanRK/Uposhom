import { EMAIL_OTP_LENGTH as SHARED_EMAIL_OTP_LENGTH } from '@uposhom/shared';
import { toLatinDigits } from './bangla';

/**
 * Applink's OTP service (Premium subscription, Family Link) sends 5-digit SMS codes, for example
 * 22436. Change it here if Applink ever changes it.
 */
export const OTP_LENGTH = 5;

/**
 * Our own emailed codes (sign-up, sign-in on a new phone, password reset, step-up) are 6 digits.
 * The server and the app share this number through packages/shared.
 */
export const EMAIL_OTP_LENGTH = SHARED_EMAIL_OTP_LENGTH;

/**
 * The payment code comes from a different Applink service (CaaS) whose length we have not seen
 * yet, so the payment sheet accepts what the server accepts: 4 to 8 digits.
 */
export const PAYMENT_OTP_MIN = 4;
export const PAYMENT_OTP_MAX = 8;

const digitsOnly = (input: string) => toLatinDigits(input).replace(/\D/g, '');

/** Digits only (Bangla digits become Latin), at most `length` (the SMS code's by default). */
export function cleanOtp(input: string, length: number = OTP_LENGTH): string {
  return digitsOnly(input).slice(0, length);
}

/** True when the code has exactly `length` digits (the SMS code's by default). */
export function isOtpComplete(otp: string, length: number = OTP_LENGTH): boolean {
  return otp.length === length;
}

/** Digits only, at most PAYMENT_OTP_MAX. */
export function cleanPaymentOtp(input: string): string {
  return digitsOnly(input).slice(0, PAYMENT_OTP_MAX);
}

export function isPaymentOtpComplete(otp: string): boolean {
  return otp.length >= PAYMENT_OTP_MIN && otp.length <= PAYMENT_OTP_MAX;
}
