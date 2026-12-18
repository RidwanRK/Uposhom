import { z } from 'zod';
import { normalizeEmail } from '../auth/email.js';

/**
 * Single config module. Every environment variable the API reads is validated here at
 * startup, and the process refuses to boot if anything is wrong (Master Plan section 8).
 *
 * Applink config is one endpoint variable per enabled service. An unset variable means that
 * API is not enabled. Pointing these at scripts/mock-applink.mjs is the only local-versus-live
 * switch, so never branch on NODE_ENV to choose a URL.
 *
 * Applink credentials are optional on Day 0 (they arrive by email after approval, target Day 2).
 */

const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().url().optional(),
);

const optionalAmount = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'must be a decimal BDT amount such as 30.00')
    .optional(),
);

const optionalCount = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.coerce.number().int().min(0).optional(),
);

const optionalPositiveCount = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.coerce.number().int().min(1).optional(),
);

const optionalString = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().min(1).optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: optionalString,

    // Job queue. `memory` loses queued jobs on restart; `pgboss` keeps them in Postgres and needs
    // DATABASE_URL. Keep `memory` until the Postgres stores land: pg-boss would otherwise replay
    // jobs against an sms_log and sessions that restarted empty.
    QUEUE_DRIVER: z.enum(['memory', 'pgboss']).default('memory'),

    // Where users, sessions, the SMS log and the billing ledger live. `memory` forgets everything on
    // restart (development and tests). `postgres` needs DATABASE_URL and PHONE_ENC_KEY.
    STORE_DRIVER: z.enum(['memory', 'postgres']).default('memory'),
    // AES-256 key for phone numbers: 64 hex characters (`openssl rand -hex 32`). Back it up with
    // the other secrets: without it every stored number is unreadable.
    PHONE_ENC_KEY: optionalString,

    // Shown on the public terms, privacy and support pages. Applink checks that a support contact
    // is published before approving the application, so set both before registering.
    SUPPORT_EMAIL: optionalString,
    SUPPORT_PHONE: optionalString,

    // Slack or Discord incoming-webhook URL. Alerts fire on configuration-class Applink errors,
    // charges that need a human, failed Base Size checks and dead-lettered jobs. Optional.
    ALERT_WEBHOOK_URL: optionalUrl,

    // Prices and monthly allowances. Placeholders until decided with the mentor (Master Plan 9):
    // leave unset to use the defaults in src/billing/config.ts. Amounts are decimal BDT strings.
    PLAN_FAMILY_CIRCLE_AMOUNT: optionalAmount,
    PLAN_PHARMACY_AMOUNT: optionalAmount,
    CAAS_AMOUNT_SCAN: optionalAmount,
    CAAS_AMOUNT_DOCTOR_SUMMARY: optionalAmount,
    CAAS_AMOUNT_REPORT_EXPLAIN: optionalAmount,
    // Medicine-order delivery charge: base + per km × whole km, up to DELIVERY_MAX_KM. Set by
    // Uposhom, kept by the pharmacy. Unset: ৳30 + ৳10 per km, up to 5 km (domain/orders.ts).
    DELIVERY_BASE_FEE: optionalAmount,
    DELIVERY_PER_KM_FEE: optionalAmount,
    DELIVERY_MAX_KM: optionalCount,
    FREE_SCANS_PER_MONTH: optionalCount,
    FREE_SMS_PER_MONTH: optionalCount,
    PREMIUM_SCANS_PER_MONTH: optionalCount,
    PREMIUM_SMS_PER_MONTH: optionalCount,

    // Emails that get the admin flag (agent-trace screen, GET /api/v1/admin/traces) when they sign
    // in, comma-separated, any case. When set, the list is authoritative: an address taken off it
    // loses the flag at its next sign-in.
    ADMIN_EMAILS: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() !== '' ? v : undefined),
      z
        .string()
        .transform((v, ctx) => {
          const out: string[] = [];
          for (const raw of v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)) {
            const email = normalizeEmail(raw);
            if (!email) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `not an email address: ${raw.slice(0, 3)}...`,
              });
              return z.NEVER;
            }
            out.push(email);
          }
          return out;
        })
        .optional(),
    ),

    // Outgoing mail for the sign-up, new-device, password-reset and step-up codes. Any SMTP
    // provider works (Gmail app password, Brevo, Mailgun, SES...). Unset in development: codes are
    // written to the server log instead. Unset in production: those flows answer SERVICE_TROUBLE.
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    // true for implicit TLS (usually port 465); false uses STARTTLS when the server offers it.
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    // The From header, for example "Uposhom <no-reply@uposhom.app>". Required with SMTP_HOST.
    MAIL_FROM: optionalString,

    // Caps on sign-in codes and sign-in attempts (RATE_LIMITED, "too many attempts"). Each count
    // overrides a default in src/auth/otp-service.ts; `off` switches them all off, for testing.
    // Keep them on once real users arrive. The 5-wrong-password lock stays.
    AUTH_RATE_LIMITS: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v),
      z.enum(['on', 'off']).default('on'),
    ),
    OTP_LIMIT_PER_NUMBER: optionalPositiveCount, // codes per email or number, 10 minutes
    OTP_LIMIT_PER_NUMBER_DAILY: optionalPositiveCount, // codes per email or number, 24 hours
    OTP_LIMIT_PER_IP: optionalPositiveCount, // codes per IP address, 10 minutes
    LOGIN_LIMIT_PER_IP: optionalPositiveCount, // sign-in attempts per IP address, 15 minutes

    // Whether the app offers linking a family member's own phone and inviting relatives by
    // number. Both send an SMS code to a second number, which Applink may not allow yet, so it is
    // `off` by default: the family then runs on the admin's number alone. The endpoints stay up.
    FAMILY_PHONE_LINKING: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v),
      z.enum(['on', 'off']).default('off'),
    ),

    // HMAC secret for access tokens (at least 32 characters). Mandatory in production.
    JWT_SECRET: optionalString,

    // Applink credentials (set when approval lands)
    APPLINK_APP_ID: optionalString,
    APPLINK_PASSWORD: optionalString,

    // Keyword subscribers put at the start of an MO SMS (UPOSHOM 1). Confirm with Applink.
    SMS_KEYWORD: z.string().trim().min(1).default('UPOSHOM'),
    // Outbound SMS per second Applink allows this application (E1318). Ask Applink for the figure;
    // unset means no spacing between sends.
    SMS_MAX_PER_SECOND: optionalCount,
    // Only a provisioned alias works as the SMS sender (else E1331). Unset uses the default.
    APPLINK_SMS_SOURCE_ADDRESS: optionalString,
    // Ask Applink for delivery reports on reminder SMS. `off` by default: until Applink enables
    // status reports in the account's SMS SLA, asking for one gets the whole SMS rejected (E1312).
    SMS_DELIVERY_REPORTS: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v),
      z.enum(['on', 'off']).default('off'),
    ),

    // Unguessable path segment for the five callback URLs. Mandatory in production.
    APPLINK_CALLBACK_PATH_KEY: z.string().default(''),

    // One endpoint variable per enabled Applink service
    APPLINK_SMS_SEND_URL: optionalUrl,
    APPLINK_SUBSCRIPTION_SEND_URL: optionalUrl,
    APPLINK_SUBSCRIPTION_QUERY_BASE_URL: optionalUrl,
    APPLINK_SUBSCRIPTION_CHARGING_INFO_URL: optionalUrl,
    APPLINK_OTP_REQUEST_URL: optionalUrl,
    APPLINK_OTP_VERIFY_URL: optionalUrl,
    APPLINK_CAAS_DEBIT_URL: optionalUrl,
    APPLINK_CAAS_OTP_VERIFY_URL: optionalUrl,

    // Google Places API (New) key for the map picker's search box (POST /api/v1/places/*). A
    // server key: restrict it in Google Cloud to the Places API (New) and to the server's IP. Unset:
    // the search answers SERVICE_TROUBLE and people move the map by hand.
    GOOGLE_PLACES_API_KEY: optionalString,

    // Google Cloud Text-to-Speech key (POST /api/v1/speech/synthesize): reads Bangla aloud for phones
    // that have no Bangla voice. A server key: restrict it to the Cloud Text-to-Speech API and the
    // server's IP. Unset: those phones show "no Bangla voice" instead. GOOGLE_TTS_VOICE_BN picks a
    // voice (for example bn-IN-Wavenet-A); unset, Google's default bn-IN voice.
    GOOGLE_TTS_API_KEY: optionalString,
    GOOGLE_TTS_VOICE_BN: optionalString,

    // OpenRouter & AI model configuration (Workstream C)
    OPENROUTER_API_KEY: optionalString,
    OPENROUTER_BASE_URL: optionalUrl,
    OPENROUTER_MODEL: optionalString,
    OPENROUTER_MODEL_AGENTS: optionalString,
    OPENROUTER_MODEL_VISION: optionalString,
    OPENROUTER_MODEL_VISION_FALLBACK: optionalString,
    OPENROUTER_MODEL_FALLBACK: optionalString,
    OPENROUTER_MODEL_AUDIO: optionalString,

    // Groq Whisper Speech-to-Text configuration
    GROQ_API_KEY: optionalString,
    GROQ_BASE_URL: optionalUrl,
    GROQ_MODEL_AUDIO: optionalString,
    GROQ_MODEL_AUDIO_FALLBACK: optionalString,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.APPLINK_CALLBACK_PATH_KEY.trim() === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['APPLINK_CALLBACK_PATH_KEY'],
        message: 'must be set in production (unguessable callback path segment)',
      });
    }

    if (env.STORE_DRIVER === 'postgres') {
      if (env.DATABASE_URL === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'must be set when STORE_DRIVER=postgres',
        });
      }
      if (!/^[0-9a-fA-F]{64}$/.test(env.PHONE_ENC_KEY ?? '')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['PHONE_ENC_KEY'],
          message: 'must be 64 hex characters when STORE_DRIVER=postgres (openssl rand -hex 32)',
        });
      }
    }

    if (env.SMTP_HOST !== undefined && env.MAIL_FROM === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MAIL_FROM'],
        message: 'must be set when SMTP_HOST is set, for example "Uposhom <no-reply@example.com>"',
      });
    }

    if (env.QUEUE_DRIVER === 'pgboss' && env.DATABASE_URL === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'must be set when QUEUE_DRIVER=pgboss',
      });
    }

    if (env.NODE_ENV === 'production' && (env.JWT_SECRET ?? '').length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message:
          'must be set in production (at least 32 characters, for example openssl rand -hex 32)',
      });
    }

    // Charging needs both CaaS endpoints, or neither: with only one, a started charge
    // cannot be completed.
    const hasDebit = env.APPLINK_CAAS_DEBIT_URL !== undefined;
    const hasVerify = env.APPLINK_CAAS_OTP_VERIFY_URL !== undefined;
    if (hasDebit !== hasVerify) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasDebit ? 'APPLINK_CAAS_OTP_VERIFY_URL' : 'APPLINK_CAAS_DEBIT_URL'],
        message:
          'APPLINK_CAAS_DEBIT_URL and APPLINK_CAAS_OTP_VERIFY_URL must both be set, or neither',
      });
    }
  });

export type Config = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  return result.data;
}
