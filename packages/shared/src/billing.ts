import { z } from 'zod';

export const subscriptionStatusResponse = z.object({
  status: z.enum(['INACTIVE', 'PENDING', 'ACTIVE', 'CANCELLED']),
  plan: z.enum(['FAMILY_CIRCLE', 'PHARMACY']).optional(),
  amount: z.string().optional(), // '30.00'
  currency: z.string().optional(),
  lastConfirmedAt: z.string().nullable().optional(),
});
export type SubscriptionStatusResponse = z.infer<typeof subscriptionStatusResponse>;

/**
 * Step 1 of subscribing: the phone number to bill and the consent the person ticked. The server
 * records the consent, then Applink texts an OTP to that number. A number already verified on the
 * account must be the one sent; a number held by another account is refused.
 */
export const subscribeBody = z.object({
  msisdn: z.string(),
  consentAccepted: z.literal(true),
  /** Exact wording shown on screen, stored as consent evidence. */
  consentWording: z.string(),
});

export const subscribeOtpRequestResponse = z.object({
  success: z.boolean(),
  maskedPhone: z.string(),
  expiresInSeconds: z.number(),
});

/**
 * Step 2: the same number and the code it received. A successful verify binds the number to the
 * account and activates the subscription.
 */
export const subscribeOtpVerifyBody = z.object({ msisdn: z.string(), otp: z.string() });

export const caasPurpose = z.enum(['SCAN', 'DOCTOR_SUMMARY', 'REPORT_EXPLAIN']);
export type CaasPurpose = z.infer<typeof caasPurpose>;

/**
 * `msisdn` is the phone to charge, needed only when the account has no number (Premium binds one).
 * It is used for this payment alone and not saved to the account. With a number on the account
 * it is ignored. Missing when needed: 422 PHONE_REQUIRED.
 */
export const caasInitiateBody = z.object({
  purpose: caasPurpose,
  consentWording: z.string(),
  msisdn: z.string().max(20).optional(),
});
export const caasInitiateResponse = z.object({
  chargeId: z.string(),
  amount: z.string(), // '5.00' (server-side, equal to what was disclosed)
  currency: z.string(),
  status: z.literal('OTP_SENT'),
});
export type CaasInitiateResponse = z.infer<typeof caasInitiateResponse>;

export const caasVerifyBody = z.object({ chargeId: z.string(), otp: z.string() });
export const caasStatus = z.enum([
  'OTP_SENT',
  'PENDING',
  'SETTLED',
  'FAILED',
  'INSUFFICIENT_BALANCE',
  'EXPIRED',
]);
export type CaasStatus = z.infer<typeof caasStatus>;
export const caasVerifyResponse = z.object({
  chargeId: z.string(),
  status: caasStatus,
  /** 'OTP_WRONG' lets the user retry on the same request. */
  code: z.string().optional(),
});
export type CaasVerifyResponse = z.infer<typeof caasVerifyResponse>;

/** Profiles in one family: the admin plus 1 on Free, the admin plus 6 on Premium. */
export const PROFILE_LIMITS = { free: 2, premium: 7 } as const;

const monthlyAllowance = z.object({ scans: z.number(), sms: z.number() });

export const entitlementsResponse = z.object({
  tier: z.enum(['FREE', 'PREMIUM']),
  scans: z.object({ used: z.number(), limit: z.number() }),
  sms: z.object({ used: z.number(), limit: z.number() }),
  doctorSummaryCredits: z.number().optional(),
  features: z.array(z.string()).optional(),
  /** Both tiers' monthly allowances, from server config, so the Premium screen can compare them. */
  plans: z.object({ free: monthlyAllowance, premium: monthlyAllowance }).optional(),
  /**
   * Pay-per-use prices ('5.00'), from server config. The payment sheet shows and sends exactly this
   * amount as the consent wording, so what is disclosed always equals what is charged.
   */
  prices: z.record(caasPurpose, z.string()).optional(),
});
export type EntitlementsResponse = z.infer<typeof entitlementsResponse>;
