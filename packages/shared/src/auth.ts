import { z } from 'zod';
import { circleTier } from './common.js';

export const accountType = z.enum(['INDIVIDUAL', 'PHARMACY']);
export type AccountType = z.infer<typeof accountType>;

/**
 * Accounts (one per email: family OR pharmacy). Sign-up is name, email and password, then a code
 * emailed by our own server (no Applink call). Sign-in is email and password; the code is only
 * asked on a device the server has not seen (no deviceToken, or one that does not match). Forgot
 * password is email, code, new password. A phone number is asked only when subscribing to Premium.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 60;
export const EMAIL_MAX_LENGTH = 254;
/** Emailed codes (sign-up, new device, reset, step-up). Applink's SMS codes are five digits. */
export const EMAIL_OTP_LENGTH = 6;

const password = z.string().max(PASSWORD_MAX_LENGTH);
const name = z.string().trim().min(1).max(NAME_MAX_LENGTH);
/** Checked and normalised (trimmed, lower-cased) by the server; the app sends it as typed. */
const email = z.string().max(EMAIL_MAX_LENGTH);
/** Opaque, issued by the server after an OTP check. The app keeps it in secure storage. */
const deviceToken = z.string().min(16).max(128);

export const signupRequestBody = z.object({
  email,
  accountType,
  name,
  password,
});
export const signupVerifyBody = signupRequestBody.extend({ otp: z.string() });

/** Answer to every "email me a code" call (sign-up, new-device sign-in, password reset). */
export const otpRequestResponse = z.object({
  success: z.boolean(),
  /** ra***@gmail.com */
  maskedEmail: z.string(),
  expiresInSeconds: z.number(),
});

export const sessionUser = z.object({
  id: z.string(),
  /** Lower-cased. Null only for accounts made before email sign-in. */
  email: z.string().nullable().optional(),
  /** Normalised 8801XXXXXXXXX, set once a number is verified while subscribing to Premium. */
  msisdn: z.string().nullable().optional(),
  role: z.enum(['FAMILY_ADMIN', 'PHARMACY_OWNER']),
  /** Typed at sign-up. Null for accounts made before names were asked. */
  name: z.string().nullable().optional(),
  /** Proposed addition: the admin flag that unlocks the Agent Traces screen. */
  isAdmin: z.boolean().optional(),
});
export type SessionUser = z.infer<typeof sessionUser>;

/** A signed-in session: sign-up verify, sign-in (trusted device or after its code) and reset. */
export const authSessionResponse = z.object({
  success: z.boolean(),
  token: z.string(),
  /** Rotating 90-day refresh token (Master Plan section 5). */
  refreshToken: z.string().optional(),
  user: sessionUser,
  /** Present when this device was just proven with a code: send it with the next sign-in. */
  deviceToken: z.string().optional(),
  circle: z
    .object({ id: z.string(), tier: circleTier, memberCount: z.number() })
    .nullable()
    .optional(),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponse>;

export const loginBody = z.object({
  email,
  password,
  deviceToken: deviceToken.optional(),
});
/** Either a session (known device) or "a code was sent" (new device). */
export const loginResponse = z.union([
  authSessionResponse.extend({ otpRequired: z.literal(false) }),
  otpRequestResponse.extend({ otpRequired: z.literal(true) }),
]);
export type LoginResponse = z.infer<typeof loginResponse>;
export const loginVerifyBody = z.object({ email, otp: z.string() });

export const passwordResetRequestBody = z.object({ email });
export const passwordResetVerifyBody = z.object({
  email,
  otp: z.string(),
  password,
});

export const refreshBody = z.object({ refreshToken: z.string() });
export const refreshResponse = z.object({ token: z.string(), refreshToken: z.string().optional() });

/** POST /auth/password/confirm: the signed-in user's own password (unlocking a locked phone). */
export const passwordConfirmBody = z.object({ password: z.string().min(1).max(200) });

/** Step-up code (emailed) before a sensitive action (remove a person, delete my data). */
export const stepUpVerifyBody = z.object({ otp: z.string() });
export const stepUpVerifyResponse = z.object({ stepUpToken: z.string() });
