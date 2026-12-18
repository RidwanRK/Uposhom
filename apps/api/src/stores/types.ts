/**
 * Persistence ports for the Applink-side tables (Master Plan section 8: users, otp_sessions,
 * consents, sessions, callback_dedupe). Day 1 ships in-memory implementations so the flows work
 * on the mock; Postgres implementations replace them when B's Drizzle migrations land. Nothing
 * outside src/stores may know which implementation is in use.
 */

export type AccountType = 'INDIVIDUAL' | 'PHARMACY';

export interface UserRecord {
  id: string;
  /**
   * Trimmed and lower-cased: the sign-in identity. Becomes `email_enc` (encrypted) in Postgres. Null
   * only for accounts made before email sign-in.
   */
  email: string | null;
  /**
   * Normalised 8801XXXXXXXXX, encrypted as `phone_enc` in Postgres. Null until a number is verified
   * while subscribing to Premium (one account per number).
   */
  msisdn: string | null;
  accountType: AccountType;
  isAdmin: boolean;
  /**
   * Exactly as Applink returned it from the Premium subscription OTP verify: opaque, possibly
   * masked. Never client-visible. Null until a number is verified.
   */
  subscriberId: string | null;
  applinkSubscriptionStatus: string | null;
  /** Typed at sign-up. Null for accounts made before names were asked. */
  name: string | null;
  /** False for accounts made before passwords: they set one through the reset flow. */
  hasPassword: boolean;
  /** Wrong passwords since the last success or lockout. */
  failedLogins: number;
  /** Sign-in is refused until then. */
  lockedUntil: Date | null;
  createdAt: Date;
}

export interface UserStore {
  findById(id: string): Promise<UserRecord | null>;
  /** By the normalised (lower-cased) email. */
  findByEmail(email: string): Promise<UserRecord | null>;
  /** By the verified Premium number. Accounts with no number are never found here. */
  findByMsisdn(msisdn: string): Promise<UserRecord | null>;
  /** Callbacks identify people by the opaque subscriber id, never by the typed number. */
  findBySubscriberId(subscriberId: string): Promise<UserRecord | null>;
  /**
   * Erases everything the Applink side holds about this person (right to delete): sessions,
   * consents, OTP sessions (to their email and their number), the SMS log and subscription mirror for their subscriber id,
   * entitlements and usage counters, and the account itself. Charges are ANONYMISED, not deleted:
   * the ledger is needed to investigate a dispute and then holds no link to a person. A STOP
   * entry is kept on purpose so the number is never messaged again.
   */
  erase(userId: string): Promise<void>;
  /**
   * Creates a password account after the emailed sign-up code was verified. One account per email:
   * returns null, and changes nothing, when the address already has one (of either type). The
   * account has no number until Premium.
   */
  createAccount(input: {
    email: string;
    accountType: AccountType;
    name: string;
    passwordHash: string;
  }): Promise<UserRecord | null>;
  /**
   * Binds a number verified by the Premium subscription OTP, with the subscriber id Applink gave
   * for it. One account per number: returns false, and changes nothing, when another account holds
   * the number or the subscriber id, or this account already holds a different number.
   */
  attachPhone(input: {
    userId: string;
    msisdn: string;
    subscriberId: string;
    subscriptionStatus: string | null;
  }): Promise<boolean>;
  /** The stored scrypt hash, or null when no password is set. Never leaves the auth service. */
  passwordHash(userId: string): Promise<string | null>;
  /** Sets (or replaces) the password and clears any lockout. */
  setPassword(userId: string, passwordHash: string): Promise<void>;
  /**
   * Counts a wrong password. On the `limit`-th one in a row the account locks until now + lockMs
   * and the count restarts. Returns the lock time when this call locked it, else null.
   */
  recordFailedLogin(
    userId: string,
    now: Date,
    rule: { limit: number; lockMs: number },
  ): Promise<Date | null>;
  clearFailedLogins(userId: string): Promise<void>;
  /**
   * Insert or update by msisdn, with no password: an account whose number is already verified.
   * `accountType` and `email` are only applied on insert. Seeds accounts in tests; accounts made
   * this way set a password through the reset flow.
   */
  upsertVerified(input: {
    msisdn: string;
    email?: string | null;
    accountType: AccountType;
    subscriberId: string | null;
    subscriptionStatus: string | null;
  }): Promise<UserRecord>;
  /** Grants or withdraws the admin flag (agent-trace screen). Set from ADMIN_EMAILS at sign-in. */
  setAdmin(userId: string, isAdmin: boolean): Promise<void>;
}

/**
 * SIGNUP, LOGIN, PASSWORD_RESET and STEP_UP codes are ours, emailed. FAMILY_LINK and SUBSCRIBE codes
 * are Applink's, texted to a number.
 */
export type OtpPurpose =
  'SIGNUP' | 'LOGIN' | 'PASSWORD_RESET' | 'STEP_UP' | 'FAMILY_LINK' | 'SUBSCRIBE';

export interface OtpSessionRecord {
  id: string;
  /** Where the code went: a lower-cased email, or a normalised number for an Applink code. */
  address: string;
  purpose: OtpPurpose;
  /**
   * Applink's referenceNo, or for an emailed code the hash of the code. Kept server-side only.
   * Never logged, never returned to the app.
   */
  referenceNo: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  /** What the code is for beyond its purpose: the profile id (FAMILY_LINK) or user id (SUBSCRIBE). */
  context: string | null;
}

export interface OtpSessionStore {
  /** Invalidates any earlier open session for the address, then stores this one. */
  create(input: {
    address: string;
    purpose: OtpPurpose;
    referenceNo: string;
    expiresAt: Date;
    context?: string;
  }): Promise<OtpSessionRecord>;
  /** Latest unconsumed, unexpired session for the address. */
  findOpen(address: string, now: Date): Promise<OtpSessionRecord | null>;
  incrementAttempts(id: string): Promise<number>;
  consume(id: string, now: Date): Promise<void>;
}

export interface ConsentRecord {
  id: string;
  /** Set once the person has an account. Sign-up consent is recorded before that, by number. */
  userId: string | null;
  msisdn: string | null;
  /** Set when the consent is a dependent's (Family Link): the profile it was given for. */
  profileId: string | null;
  /** What was shown and accepted, for example 'SIGNUP_OTP_V1' or 'FAMILY_CIRCLE_V1'. */
  kind: string;
  channel: 'APP' | 'SMS';
  ip: string | null;
  /** The exact wording shown on screen, kept as consent evidence. */
  wording: string | null;
  amount: string | null;
  currency: string | null;
  frequency: string | null;
  createdAt: Date;
}

export interface ConsentStore {
  record(
    input: {
      userId?: string;
      msisdn?: string;
      profileId?: string;
      kind: string;
      channel: 'APP' | 'SMS';
      ip: string | null;
      wording?: string;
      amount?: string;
      currency?: string;
      frequency?: string;
    },
    now: Date,
  ): Promise<ConsentRecord>;
  /** True if the user has recorded this kind of consent at least once. Part of the Premium gate. */
  hasKind(userId: string, kind: string): Promise<boolean>;
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface SessionStore {
  create(input: { userId: string; refreshHash: string; expiresAt: Date }): Promise<SessionRecord>;
  findByRefreshHash(hash: string): Promise<SessionRecord | null>;
  /** Atomically replaces the refresh hash if the session is still live. Returns false otherwise. */
  rotate(id: string, oldHash: string, newHash: string, expiresAt: Date): Promise<boolean>;
  revoke(id: string, now: Date): Promise<void>;
  /** Signs the user out everywhere (after a password reset). */
  revokeAllForUser(userId: string, now: Date): Promise<void>;
}

/**
 * Devices proven with an emailed code. Sign-in on one of them needs only the password. The app holds
 * the token; we keep its SHA-256 hash.
 */
export interface TrustedDeviceStore {
  add(input: { userId: string; tokenHash: string; expiresAt: Date }, now: Date): Promise<void>;
  /** True when the token is this user's and unexpired; it is then extended to `extendTo`. */
  useIfLive(userId: string, tokenHash: string, now: Date, extendTo: Date): Promise<boolean>;
  /** Forgets every device of the user (after a password reset). */
  revokeAllForUser(userId: string): Promise<void>;
}

export interface DedupeStore {
  /** True the first time a key is seen, false on every redelivery. */
  firstSeen(key: string, now: Date): Promise<boolean>;
}

/** Sliding-window counter used by the OTP rate limits. */
export interface RateLimitStore {
  /** Counts a hit and reports whether the limit is exceeded. */
  hit(
    key: string,
    limit: number,
    windowMs: number,
    now: Date,
  ): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
}

export type SmsStatus =
  | 'PENDING' // row written, Applink not (successfully) called yet: safe to retry
  | 'SUBMITTED' // Applink accepted it; delivery reports update deliveryStatus
  | 'FAILED' // rejected for this recipient, will not be retried
  | 'UNKNOWN' // transport failure after sending: it may have gone out, never re-sent blindly
  | 'SKIPPED'; // suppressed (opted out, dead or blocked number)

export type DeliveryStatus =
  'DELIVERED' | 'EXPIRED' | 'DELETED' | 'UNDELIVERABLE' | 'ACCEPTED' | 'UNKNOWN' | 'REJECTED';

import type { PurgeCounts } from '../ops/retention.js';

/** No message bodies: sms_log holds identifiers and statuses only. */
export interface SmsLogRecord {
  id: string;
  idempotencyKey: string;
  subscriberId: string;
  purpose: string;
  critical: boolean;
  status: SmsStatus;
  /** Applink's requestId, which delivery reports carry. */
  requestId: string | null;
  applinkStatusCode: string | null;
  deliveryStatus: DeliveryStatus | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SmsLogStore {
  /** Idempotent on idempotencyKey: an existing row is returned with created false. */
  create(
    input: Pick<SmsLogRecord, 'idempotencyKey' | 'subscriberId' | 'purpose' | 'critical'>,
    now: Date,
  ): Promise<{ record: SmsLogRecord; created: boolean }>;
  findByIdempotencyKey(key: string): Promise<SmsLogRecord | null>;
  findByRequestId(requestId: string): Promise<SmsLogRecord | null>;
  update(
    id: string,
    patch: Partial<
      Pick<SmsLogRecord, 'status' | 'requestId' | 'applinkStatusCode' | 'deliveryStatus'>
    >,
    now: Date,
  ): Promise<SmsLogRecord | null>;
  /** Most recent sends to a subscriber, newest first. */
  recentForSubscriber(subscriberId: string, limit: number): Promise<SmsLogRecord[]>;
}

export type SuppressionReason =
  | 'STOP' // the subscriber opted out (SMS, app or operator notification)
  | 'DEAD_NUMBER' // repeated UNDELIVERABLE
  | 'BLOCKED'; // Applink E1342: blacklisted, no further messages

export interface OptOutStore {
  /**
   * STOP outranks the other reasons, and a person's own STOP (SMS or APP) outranks one that came
   * from a notification, so clearNotificationStop can never lift it.
   */
  suppress(
    input: {
      subscriberId: string;
      reason: SuppressionReason;
      source: 'SMS' | 'APP' | 'NOTIFICATION' | 'SYSTEM';
    },
    now: Date,
  ): Promise<void>;
  /** The reason a number is suppressed, or null when we may message it. */
  suppressionFor(subscriberId: string): Promise<SuppressionReason | null>;
  /**
   * Lifts a STOP after the person re-subscribes with fresh, recorded consent. Never lifts BLOCKED
   * (Applink blacklisted the number) or DEAD_NUMBER (it does not receive messages).
   */
  clearStop(subscriberId: string): Promise<void>;
  /**
   * Lifts a STOP that only came from an Applink UNREGISTERED notification, once Applink reports the
   * subscription active again. A STOP the person gave us (SMS or APP) stays: only a fresh consent
   * lifts that one. Returns whether anything was lifted.
   */
  clearNotificationStop(subscriberId: string): Promise<boolean>;
}

export type SubscriptionPlan = 'FAMILY_CIRCLE' | 'PHARMACY';

export interface SubscriptionRecord {
  subscriberId: string;
  userId: string | null;
  /** As Applink reports it: REGISTERED, TRIAL, REG_PENDING, TEMPORARY_BLOCKED, UNREGISTERED, INITIAL. */
  status: string;
  frequency: string | null;
  plan: SubscriptionPlan | null;
  /** When WE called Register for the plan. Without it a REGISTERED status never unlocks Premium. */
  registerRequestedAt: Date | null;
  lastConfirmedAt: Date | null;
  confirmedBy: 'NOTIFICATION' | 'REGISTER_RESPONSE' | 'OTP_VERIFY' | 'SWEEP' | null;
  updatedAt: Date;
}

export interface SubscriptionStore {
  get(subscriberId: string): Promise<SubscriptionRecord | null>;
  findByUserId(userId: string): Promise<SubscriptionRecord | null>;
  /** Merge: fields left undefined are untouched. Creates the row if it does not exist. */
  upsert(
    patch: {
      subscriberId: string;
      userId?: string | null;
      status?: string;
      frequency?: string | null;
      plan?: SubscriptionPlan | null;
      registerRequestedAt?: Date | null;
      confirmedAt?: Date | null;
      confirmedBy?: SubscriptionRecord['confirmedBy'];
    },
    now: Date,
  ): Promise<SubscriptionRecord>;
  /** Rows never confirmed, or not confirmed since `before`: the nightly sweep's work list. */
  listStale(before: Date, limit: number): Promise<SubscriptionRecord[]>;
}

export type ChargeStatus =
  | 'PENDING' // ledger row written, Applink not yet called
  | 'OTP_SENT' // step 1 returned P1003: the OTP is with the subscriber, nothing is charged
  | 'PROCESSING' // step 2 accepted: submitted, awaiting the charging notification
  | 'PARTIAL' // a partial charging notification arrived
  | 'SETTLED' // fully paid: fulfilled
  | 'FAILED'
  | 'INSUFFICIENT_BALANCE'
  | 'EXPIRED';

export interface ChargeRecord {
  externalTrxId: string;
  /** Null once the account has been erased: the charge stays as an anonymous ledger entry. */
  userId: string | null;
  subscriberId: string;
  purpose: string;
  /** Decimal BDT string such as "5.00". */
  amount: string;
  currency: string;
  status: ChargeStatus;
  requestCorrelator: string | null;
  internalTrxId: string | null;
  referenceId: string | null;
  paidAmount: string | null;
  balanceDue: string | null;
  otpAttempts: number;
  fulfilledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChargeStore {
  create(
    input: Pick<
      ChargeRecord,
      'externalTrxId' | 'subscriberId' | 'purpose' | 'amount' | 'currency'
    > & { userId: string },
    now: Date,
  ): Promise<ChargeRecord>;
  get(externalTrxId: string): Promise<ChargeRecord | null>;
  update(
    externalTrxId: string,
    patch: Partial<
      Pick<
        ChargeRecord,
        | 'status'
        | 'requestCorrelator'
        | 'internalTrxId'
        | 'referenceId'
        | 'paidAmount'
        | 'balanceDue'
        | 'fulfilledAt'
      >
    >,
    now: Date,
  ): Promise<ChargeRecord | null>;
  incrementOtpAttempts(externalTrxId: string): Promise<number>;
  /** Charges still unsettled and untouched since `olderThan`: the reconciliation work list. */
  listOpen(olderThan: Date, limit: number): Promise<ChargeRecord[]>;
}

export interface EntitlementStore {
  /** Idempotent on chargeId: a settled charge grants its entitlement exactly once. */
  grant(
    input: { userId: string; feature: string; quantity: number; chargeId: string },
    now: Date,
  ): Promise<{ granted: boolean }>;
  /** Unused credits for the feature. */
  available(userId: string, feature: string): Promise<number>;
  /** Takes one credit if there is one. Atomic: two requests cannot spend the same credit. */
  consume(userId: string, feature: string): Promise<boolean>;
}

export interface UsageStore {
  get(userId: string, counter: string, period: string): Promise<number>;
  increment(userId: string, counter: string, period: string, by?: number): Promise<number>;
  /**
   * Adds one only while the counter is below `limit`, atomically. Returns the new value, or null
   * when the limit is already reached. Two simultaneous requests cannot both take the last unit.
   */
  incrementIfBelow(
    userId: string,
    counter: string,
    period: string,
    limit: number,
  ): Promise<number | null>;
}

export interface MaintenanceStore {
  /** Deletes rows past their retention (src/ops/retention.ts). Returns how many of each. */
  purge(now: Date): Promise<PurgeCounts>;
}

export interface Stores {
  users: UserStore;
  otpSessions: OtpSessionStore;
  consents: ConsentStore;
  sessions: SessionStore;
  devices: TrustedDeviceStore;
  dedupe: DedupeStore;
  smsLog: SmsLogStore;
  subscriptions: SubscriptionStore;
  charges: ChargeStore;
  entitlements: EntitlementStore;
  usage: UsageStore;
  optOuts: OptOutStore;
  rateLimit: RateLimitStore;
  maintenance: MaintenanceStore;
}
