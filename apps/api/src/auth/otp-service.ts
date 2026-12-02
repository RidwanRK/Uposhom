import {
  ApplinkError,
  maskAddress,
  normalizeBdMsisdn,
  type ApplinkClient,
} from '@uposhom/applink-client';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { EMAIL_OTP_LENGTH, PASSWORD_MIN_LENGTH } from '@uposhom/shared';
import { ApiError } from '../errors.js';
import { codeEmail, type Mailer } from '../mail/mailer.js';
import { maskEmail, normalizeEmail } from './email.js';
import { burnPasswordCheck, hashPassword, verifyPassword } from './passwords.js';
import type { AccountType, OtpPurpose, Stores, UserRecord } from '../stores/types.js';
import { REFRESH_TOKEN_TTL_MS, hashRefreshToken, type Role, type TokenService } from './tokens.js';

export const OTP_VALIDITY_SECONDS = 300; // Applink OTPs are valid five minutes
/** Emailed codes can sit in a slow inbox for a while, so they live a little longer. */
export const EMAIL_OTP_VALIDITY_SECONDS = 600;
export const MAX_VERIFY_ATTEMPTS = 5;
/**
 * Applink's OTP (Premium subscription, Family Link) is five digits. Anything else is refused here,
 * before Applink is called; a five-digit code is then checked by Applink itself (otp/verify), never
 * by us, so only the code the phone received passes. Payment (CaaS) codes are a separate service
 * (billing/caas.ts).
 */
export const OTP_DIGITS = 5;
const OTP_FORMAT = new RegExp(`^\\d{${OTP_DIGITS}}$`);
/** Our own emailed codes: sign-up, sign-in on a new device, password reset and step-up. */
const EMAIL_OTP_FORMAT = new RegExp(`^\\d{${EMAIL_OTP_LENGTH}}$`);

/**
 * How many codes and sign-ins are allowed before the server answers RATE_LIMITED. Codes go to an
 * address (an email, or a number for Applink's paid SMS), so some cap keeps the endpoints from being
 * a bombing tool; the defaults are loose enough for a team testing on one Wi-Fi. Each count can be
 * changed from the server's .env (OTP_LIMIT_*, LOGIN_LIMIT_PER_IP), and AUTH_RATE_LIMITS=off turns
 * them all off.
 */
export interface AuthRateLimits {
  /** Codes per address (email or number) in 10 minutes. */
  otpPerNumber: number;
  /** Codes per address (email or number) in 24 hours. */
  otpPerNumberDaily: number;
  /** Codes per IP address in 10 minutes (everyone on one Wi-Fi shares an address). */
  otpPerIp: number;
  /** Sign-in attempts per IP address in 15 minutes. */
  loginPerIp: number;
}

export const DEFAULT_AUTH_RATE_LIMITS: AuthRateLimits = {
  otpPerNumber: 10,
  otpPerNumberDaily: 50,
  otpPerIp: 60,
  loginPerIp: 200,
};

const OTP_WINDOW_MS = 10 * 60 * 1000;
const OTP_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
const LOGIN_IP_WINDOW_MS = 15 * 60 * 1000;

/** A device proven with a code skips the code at sign-in for this long (renewed on each use). */
export const TRUSTED_DEVICE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

/** Wrong passwords lock the account. Not affected by AUTH_RATE_LIMITS: it protects the account. */
export const LOGIN_LIMITS = {
  lock: { limit: 5, lockMs: 15 * 60 * 1000 },
} as const;

export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * An emailed code is stored only as this hash, bound to the address it went to. Six digits are few,
 * so the attempt cap and the short expiry carry the weight; the hash keeps a database read from
 * handing out live codes directly.
 */
function hashEmailCode(email: string, code: string): string {
  return createHash('sha256').update(`uposhom/email-otp:${email}:${code}`).digest('hex');
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Kept as an alias: the OTP flow predates the shared ApiError. */
export const AuthError = ApiError;
export type AuthError = ApiError;

/** Maps an Applink status code to what the app is allowed to see (design.md Screen 10). */
function mapApplinkError(err: unknown): AuthError {
  if (err instanceof ApplinkError) {
    switch (err.statusCode) {
      case 'E1317':
        return new AuthError('NUMBER_NOT_ACCEPTED', 422);
      case 'E1342':
        return new AuthError('NUMBER_BLOCKED', 403);
      case 'E1343':
        return new AuthError('NOT_ON_TEST_LIST', 403);
      case 'E1850':
        return new AuthError('OTP_WRONG', 401);
      case 'E1851':
      case 'E1855':
        return new AuthError('OTP_EXPIRED', 410);
      default:
        return new AuthError('SERVICE_TROUBLE', 503); // E1856, E1603, configuration, anything else
    }
  }
  return new AuthError('SERVICE_TROUBLE', 503);
}

export interface OtpServiceDeps {
  stores: Stores;
  /**
   * Applink, used only for the Premium subscription and Family Link codes. Undefined when the OTP
   * endpoints are not configured: those flows then report SERVICE_TROUBLE.
   */
  applink: ApplinkClient | undefined;
  /** Sends the sign-up, sign-in, reset and step-up codes. Undefined: those report SERVICE_TROUBLE. */
  mailer: Mailer | undefined;
  tokens: TokenService;
  log: { warn: (obj: object, msg: string) => void };
  now?: () => Date;
  /**
   * Lower-cased emails that hold the admin flag (ADMIN_EMAILS). Applied at every sign-in. Undefined
   * leaves the flag as it is in the database.
   */
  adminEmails?: ReadonlySet<string>;
  /** Overrides for DEFAULT_AUTH_RATE_LIMITS, or false to switch the code and sign-in caps off. */
  rateLimits?: Partial<AuthRateLimits> | false;
}

export interface VerifiedSession {
  user: UserRecord;
  role: Role;
  token: string;
  refreshToken: string;
  /** Set when this device was just proven with a code: the app keeps it for the next sign-in. */
  deviceToken?: string;
}

export function maskMsisdn(msisdn: string): string {
  // 8801973579363 -> 019****9363 (local form, as the app shows it)
  const local = `0${msisdn.slice(3)}`;
  return `${local.slice(0, 3)}****${local.slice(-4)}`;
}

type EmailPurpose = Extract<OtpPurpose, 'SIGNUP' | 'LOGIN' | 'PASSWORD_RESET' | 'STEP_UP'>;
type ApplinkPurpose = Extract<OtpPurpose, 'FAMILY_LINK' | 'SUBSCRIBE'>;

export function createOtpService(deps: OtpServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const limits =
    deps.rateLimits === false ? null : { ...DEFAULT_AUTH_RATE_LIMITS, ...deps.rateLimits };

  /** The per-address and per-IP limits, shared by emailed and Applink codes. */
  async function limitSends(address: string, ip: string, t: Date): Promise<void> {
    if (!limits) return; // AUTH_RATE_LIMITS=off
    const checks = [
      [`otp:num:${address}`, limits.otpPerNumber, OTP_WINDOW_MS],
      [`otp:day:${address}`, limits.otpPerNumberDaily, OTP_DAILY_WINDOW_MS],
      [`otp:ip:${ip}`, limits.otpPerIp, OTP_WINDOW_MS],
    ] as const;
    for (const [key, limit, windowMs] of checks) {
      const res = await deps.stores.rateLimit.hit(key, limit, windowMs, t);
      if (!res.allowed) throw new AuthError('RATE_LIMITED', 429, res.retryAfterSeconds);
    }
  }

  /**
   * Rate limits, a random code, its hash in an OTP session, then the email. No Applink call: account
   * codes are ours. If the mail server refuses it the session is closed, so nothing is left open.
   */
  async function sendEmailCode(
    email: string,
    ip: string,
    purpose: EmailPurpose,
  ): Promise<{ maskedEmail: string; expiresInSeconds: number }> {
    if (!deps.mailer) throw new AuthError('SERVICE_TROUBLE', 503);
    const t = now();
    await limitSends(email, ip, t);

    const code = randomInt(0, 10 ** EMAIL_OTP_LENGTH)
      .toString()
      .padStart(EMAIL_OTP_LENGTH, '0');
    const session = await deps.stores.otpSessions.create({
      address: email,
      purpose,
      referenceNo: hashEmailCode(email, code),
      expiresAt: new Date(t.getTime() + EMAIL_OTP_VALIDITY_SECONDS * 1000),
    });
    try {
      await deps.mailer.send({
        to: email,
        ...codeEmail(code, Math.round(EMAIL_OTP_VALIDITY_SECONDS / 60)),
      });
    } catch (err) {
      await deps.stores.otpSessions.consume(session.id, t);
      deps.log.warn(
        { to: maskEmail(email), err: err instanceof Error ? err.name : 'unknown', purpose },
        'otp email failed',
      );
      throw new AuthError('SERVICE_TROUBLE', 503);
    }
    return { maskedEmail: maskEmail(email), expiresInSeconds: EMAIL_OTP_VALIDITY_SECONDS };
  }

  /** Attempt cap, expiry and purpose, then the hash. The last wrong try closes the session. */
  async function checkEmailCode(email: string, code: string, purpose: EmailPurpose): Promise<void> {
    const t = now();
    const session = await deps.stores.otpSessions.findOpen(email, t);
    // A code requested for one purpose can never be spent on another.
    if (!session || session.purpose !== purpose || session.attempts >= MAX_VERIFY_ATTEMPTS) {
      throw new AuthError('OTP_EXPIRED', 410);
    }
    // Count the attempt before comparing, so parallel guesses cannot exceed the cap.
    const attempts = await deps.stores.otpSessions.incrementAttempts(session.id);
    if (attempts > MAX_VERIFY_ATTEMPTS) throw new AuthError('OTP_EXPIRED', 410);
    if (!sameHash(session.referenceNo, hashEmailCode(email, code))) {
      if (attempts >= MAX_VERIFY_ATTEMPTS) await deps.stores.otpSessions.consume(session.id, t);
      throw new AuthError('OTP_WRONG', 401);
    }
    await deps.stores.otpSessions.consume(session.id, t);
  }

  /** Rate limits, consent (Family Link), the Applink request, and the stored OTP session. */
  async function sendOtp(
    msisdn: string,
    ip: string,
    purpose: ApplinkPurpose,
    opts: { familyLink?: { userId: string; profileId: string }; context?: string } = {},
  ): Promise<{ maskedPhone: string; expiresInSeconds: number }> {
    if (!deps.applink) throw new AuthError('SERVICE_TROUBLE', 503);

    const t = now();
    await limitSends(msisdn, ip, t);

    // Family Link verify activates an Applink subscription for the DEPENDENT's number, so their
    // consent is recorded against their profile before the code goes out. The admin who asked is
    // kept as the user who showed them the disclosure. (The Premium consent is recorded by the
    // subscription service before it calls requestSubscription.)
    const { familyLink } = opts;
    if (purpose === 'FAMILY_LINK' && familyLink) {
      await deps.stores.consents.record(
        {
          msisdn,
          userId: familyLink.userId,
          profileId: familyLink.profileId,
          kind: 'FAMILY_LINK_OTP_V1',
          channel: 'APP',
          ip,
        },
        t,
      );
    }

    let referenceNo: string | undefined;
    try {
      const res = await deps.applink.requestOtp({ subscriberId: msisdn });
      referenceNo = res.referenceNo;
    } catch (err) {
      deps.log.warn(
        {
          subscriber: maskAddress(msisdn),
          statusCode: (err as { statusCode?: string }).statusCode,
        },
        'otp request failed',
      );
      throw mapApplinkError(err);
    }
    if (!referenceNo) throw new AuthError('SERVICE_TROUBLE', 503);

    const context = familyLink?.profileId ?? opts.context;
    await deps.stores.otpSessions.create({
      address: msisdn,
      purpose,
      referenceNo,
      expiresAt: new Date(t.getTime() + OTP_VALIDITY_SECONDS * 1000),
      ...(context ? { context } : {}),
    });
    return { maskedPhone: maskMsisdn(msisdn), expiresInSeconds: OTP_VALIDITY_SECONDS };
  }

  /** Attempt cap, expiry, the Applink verify call, error mapping. Returns what Applink answered. */
  async function checkOtp(msisdn: string, otp: string, purpose: ApplinkPurpose, context?: string) {
    if (!deps.applink) throw new AuthError('SERVICE_TROUBLE', 503);

    const t = now();
    const session = await deps.stores.otpSessions.findOpen(msisdn, t);
    // A code requested for one purpose (or one profile, or one account) can never be spent on
    // another.
    if (
      !session ||
      session.purpose !== purpose ||
      (context !== undefined && session.context !== context) ||
      session.attempts >= MAX_VERIFY_ATTEMPTS
    ) {
      throw new AuthError('OTP_EXPIRED', 410);
    }
    // Count the attempt before calling Applink, so a crash cannot grant a free retry.
    const attempts = await deps.stores.otpSessions.incrementAttempts(session.id);
    if (attempts > MAX_VERIFY_ATTEMPTS) throw new AuthError('OTP_EXPIRED', 410);

    let verified;
    try {
      verified = await deps.applink.verifyOtp({ referenceNo: session.referenceNo, otp });
    } catch (err) {
      const mapped = mapApplinkError(err);
      if (mapped.code === 'OTP_EXPIRED') await deps.stores.otpSessions.consume(session.id, t);
      if (mapped.code === 'SERVICE_TROUBLE') {
        deps.log.warn(
          { statusCode: (err as { statusCode?: string }).statusCode },
          'otp verify failed',
        );
      }
      throw mapped;
    }
    await deps.stores.otpSessions.consume(session.id, t);
    return verified;
  }

  /** Keeps the admin flag in line with ADMIN_EMAILS. Only a proven address can pick it up. */
  async function syncAdmin(user: UserRecord): Promise<UserRecord> {
    if (!deps.adminEmails) return user;
    const isAdmin = user.email !== null && deps.adminEmails.has(user.email);
    if (isAdmin === user.isAdmin) return user;
    await deps.stores.users.setAdmin(user.id, isAdmin);
    return { ...user, isAdmin };
  }

  function checkPassword(password: string): void {
    if (password.length < PASSWORD_MIN_LENGTH) throw new AuthError('WEAK_PASSWORD', 422);
  }

  function accountExists(user: UserRecord): AuthError {
    return new AuthError(
      user.accountType === 'PHARMACY' ? 'ACCOUNT_EXISTS_PHARMACY' : 'ACCOUNT_EXISTS_FAMILY',
      409,
    );
  }

  /** Remembers this device for TRUSTED_DEVICE_TTL_MS. Returns the token for the app to keep. */
  async function trustDevice(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const t = now();
    await deps.stores.devices.add(
      {
        userId,
        tokenHash: hashDeviceToken(token),
        expiresAt: new Date(t.getTime() + TRUSTED_DEVICE_TTL_MS),
      },
      t,
    );
    return token;
  }

  /** The code went to the number we know; whoever answered must be the subscriber we know. */
  function sameSubscriber(user: UserRecord, verified: { subscriberId?: string | undefined }) {
    if (user.subscriberId && verified.subscriberId && verified.subscriberId !== user.subscriberId) {
      throw new AuthError('OTP_WRONG', 401);
    }
  }

  /** A typed address in its one stored form, or INVALID_EMAIL. */
  function emailOf(input: string): string {
    const email = normalizeEmail(input);
    if (!email) throw new AuthError('INVALID_EMAIL', 422);
    return email;
  }

  /**
   * Sign-up, step 1: checks the form, refuses an address that already has an account (one per
   * email, family OR pharmacy), then emails the code.
   */
  async function requestSignup(input: {
    email: string;
    accountType: AccountType;
    name: string;
    password: string;
    ip: string;
  }): Promise<{ maskedEmail: string; expiresInSeconds: number }> {
    const email = emailOf(input.email);
    checkPassword(input.password);
    const existing = await deps.stores.users.findByEmail(email);
    if (existing) throw accountExists(existing);
    return sendEmailCode(email, input.ip, 'SIGNUP');
  }

  /** Sign-up, step 2: the code, then the account. The app sends the form again with the code. */
  async function verifySignup(input: {
    email: string;
    otp: string;
    accountType: AccountType;
    name: string;
    password: string;
  }): Promise<VerifiedSession> {
    const email = normalizeEmail(input.email);
    if (!email || !EMAIL_OTP_FORMAT.test(input.otp)) throw new AuthError('INVALID_INPUT', 400);
    checkPassword(input.password);
    const existing = await deps.stores.users.findByEmail(email);
    if (existing) throw accountExists(existing);

    await checkEmailCode(email, input.otp, 'SIGNUP');
    const created = await deps.stores.users.createAccount({
      email,
      accountType: input.accountType,
      name: input.name.trim(),
      passwordHash: await hashPassword(input.password),
    });
    if (!created) {
      // Another sign-up for this address won the race.
      const winner = await deps.stores.users.findByEmail(email);
      throw winner ? accountExists(winner) : new AuthError('SERVICE_TROUBLE', 503);
    }
    const user = await syncAdmin(created);
    return { ...(await issueSession(user)), deviceToken: await trustDevice(user.id) };
  }

  /**
   * Sign-in: email and password. On a device proven before (a live deviceToken for this account)
   * that is enough; otherwise a code is emailed and verifyLogin finishes it. Wrong passwords lock
   * the account for a while; the answer never says whether the address has an account.
   */
  async function login(input: {
    email: string;
    password: string;
    deviceToken?: string | undefined;
    ip: string;
  }): Promise<
    | (VerifiedSession & { otpRequired: false })
    | { otpRequired: true; maskedEmail: string; expiresInSeconds: number }
  > {
    const t = now();
    if (limits) {
      const ipHit = await deps.stores.rateLimit.hit(
        `login:ip:${input.ip}`,
        limits.loginPerIp,
        LOGIN_IP_WINDOW_MS,
        t,
      );
      if (!ipHit.allowed) throw new AuthError('RATE_LIMITED', 429, ipHit.retryAfterSeconds);
    }

    const email = normalizeEmail(input.email);
    const found = email ? await deps.stores.users.findByEmail(email) : null;
    if (!found || !found.email) {
      await burnPasswordCheck(input.password);
      throw new AuthError('WRONG_CREDENTIALS', 401);
    }
    const locked = (until: Date) =>
      new AuthError(
        'ACCOUNT_LOCKED',
        423,
        Math.max(1, Math.ceil((until.getTime() - t.getTime()) / 1000)),
      );
    if (found.lockedUntil && found.lockedUntil > t) throw locked(found.lockedUntil);

    const stored = await deps.stores.users.passwordHash(found.id);
    if (!stored) throw new AuthError('PASSWORD_NOT_SET', 409);
    if (!(await verifyPassword(input.password, stored))) {
      const lockedUntil = await deps.stores.users.recordFailedLogin(found.id, t, LOGIN_LIMITS.lock);
      if (lockedUntil) throw locked(lockedUntil);
      throw new AuthError('WRONG_CREDENTIALS', 401);
    }
    await deps.stores.users.clearFailedLogins(found.id);

    if (
      input.deviceToken &&
      (await deps.stores.devices.useIfLive(
        found.id,
        hashDeviceToken(input.deviceToken),
        t,
        new Date(t.getTime() + TRUSTED_DEVICE_TTL_MS),
      ))
    ) {
      const user = await syncAdmin(found);
      return { ...(await issueSession(user)), otpRequired: false };
    }
    const sent = await sendEmailCode(found.email, input.ip, 'LOGIN');
    return { ...sent, otpRequired: true };
  }

  /**
   * The signed-in user types their password again, for example to unlock a phone that was locked
   * to one family member. No SMS. Wrong passwords count towards the same lock as sign-in.
   */
  async function confirmPassword(input: { userId: string; password: string }): Promise<void> {
    const t = now();
    const found = await deps.stores.users.findById(input.userId);
    if (!found) throw new AuthError('UNAUTHENTICATED', 401);
    if (found.lockedUntil && found.lockedUntil > t) {
      throw new AuthError(
        'ACCOUNT_LOCKED',
        423,
        Math.max(1, Math.ceil((found.lockedUntil.getTime() - t.getTime()) / 1000)),
      );
    }
    const stored = await deps.stores.users.passwordHash(found.id);
    if (!stored) throw new AuthError('PASSWORD_NOT_SET', 409);
    if (!(await verifyPassword(input.password, stored))) {
      const lockedUntil = await deps.stores.users.recordFailedLogin(found.id, t, LOGIN_LIMITS.lock);
      if (lockedUntil) {
        throw new AuthError(
          'ACCOUNT_LOCKED',
          423,
          Math.max(1, Math.ceil((lockedUntil.getTime() - t.getTime()) / 1000)),
        );
      }
      throw new AuthError('WRONG_CREDENTIALS', 401);
    }
    await deps.stores.users.clearFailedLogins(found.id);
  }

  /** Sign-in on a new device, step 2. The code exists only after a correct password. */
  async function verifyLogin(input: { email: string; otp: string }): Promise<VerifiedSession> {
    const email = normalizeEmail(input.email);
    if (!email || !EMAIL_OTP_FORMAT.test(input.otp)) throw new AuthError('INVALID_INPUT', 400);
    const found = await deps.stores.users.findByEmail(email);
    if (!found) throw new AuthError('OTP_EXPIRED', 410);
    await checkEmailCode(email, input.otp, 'LOGIN');
    const user = await syncAdmin(found);
    return { ...(await issueSession(user)), deviceToken: await trustDevice(user.id) };
  }

  /**
   * Forgot password, step 1. An address with no account gets NO_ACCOUNT rather than an email.
   */
  async function requestPasswordReset(input: { email: string; ip: string }) {
    const email = emailOf(input.email);
    const found = await deps.stores.users.findByEmail(email);
    if (!found) throw new AuthError('NO_ACCOUNT', 404);
    return sendEmailCode(email, input.ip, 'PASSWORD_RESET');
  }

  /**
   * Forgot password, step 2: the code and the new password. Every other session and remembered
   * device is signed out; this device is signed in and remembered.
   */
  async function verifyPasswordReset(input: {
    email: string;
    otp: string;
    password: string;
  }): Promise<VerifiedSession> {
    const email = normalizeEmail(input.email);
    if (!email || !EMAIL_OTP_FORMAT.test(input.otp)) throw new AuthError('INVALID_INPUT', 400);
    checkPassword(input.password);
    const found = await deps.stores.users.findByEmail(email);
    if (!found) throw new AuthError('OTP_EXPIRED', 410);
    await checkEmailCode(email, input.otp, 'PASSWORD_RESET');

    await deps.stores.users.setPassword(found.id, await hashPassword(input.password));
    await deps.stores.sessions.revokeAllForUser(found.id, now());
    await deps.stores.devices.revokeAllForUser(found.id);
    const user = await syncAdmin({
      ...found,
      hasPassword: true,
      failedLogins: 0,
      lockedUntil: null,
    });
    return { ...(await issueSession(user)), deviceToken: await trustDevice(user.id) };
  }

  /** A fresh code to the signed-in user's own email, before a sensitive action. */
  async function requestStepUp(input: { userId: string; ip: string }) {
    const user = await deps.stores.users.findById(input.userId);
    if (!user) throw new AuthError('INVALID_REFRESH', 401);
    if (!user.email) throw new AuthError('EMAIL_REQUIRED', 409);
    return sendEmailCode(user.email, input.ip, 'STEP_UP');
  }

  /** Proves the person reading the inbox is the signed-in user. Returns a five-minute token. */
  async function verifyStepUp(input: { userId: string; otp: string }): Promise<string> {
    if (!EMAIL_OTP_FORMAT.test(input.otp)) throw new AuthError('INVALID_INPUT', 400);
    const user = await deps.stores.users.findById(input.userId);
    if (!user) throw new AuthError('INVALID_REFRESH', 401);
    if (!user.email) throw new AuthError('OTP_EXPIRED', 410);
    await checkEmailCode(user.email, input.otp, 'STEP_UP');
    return deps.tokens.signStepUp(user.id, now());
  }

  /**
   * The number a Premium subscription will bill. One number per account and one account per
   * number: once a number is verified on the account it is the only one accepted, and a number
   * verified on another account is refused.
   */
  async function subscriptionTarget(userId: string, rawMsisdn: string) {
    const user = await deps.stores.users.findById(userId);
    if (!user) throw new AuthError('INVALID_REFRESH', 401);
    const msisdn = normalizeBdMsisdn(rawMsisdn);
    if (!msisdn) throw new AuthError('NUMBER_NOT_ACCEPTED', 422);
    if (user.msisdn && user.msisdn !== msisdn) throw new AuthError('PHONE_MISMATCH', 409);
    const holder = await deps.stores.users.findByMsisdn(msisdn);
    if (holder && holder.id !== user.id) throw new AuthError('PHONE_IN_USE', 409);
    return { user, msisdn };
  }

  /**
   * Premium subscription, step 1 (Applink OTP API): a code to the number the person typed. The code
   * is bound to this account. The caller records the plan consent BEFORE this, because a successful
   * verify activates the subscription at Applink.
   */
  async function requestSubscription(input: { userId: string; msisdn: string; ip: string }) {
    const { msisdn } = await subscriptionTarget(input.userId, input.msisdn);
    return sendOtp(msisdn, input.ip, 'SUBSCRIBE', { context: input.userId });
  }

  /**
   * Premium subscription, step 2: Applink verifies the code and, per its docs, activates the
   * subscription. The number and its subscriber id are then bound to the account. Returns what
   * Applink answered (subscriberId and subscriptionStatus, as given).
   */
  async function verifySubscription(input: {
    userId: string;
    msisdn: string;
    otp: string;
  }): Promise<{ msisdn: string; subscriberId: string; subscriptionStatus: string | null }> {
    if (!OTP_FORMAT.test(input.otp)) throw new AuthError('INVALID_INPUT', 400);
    const { user, msisdn } = await subscriptionTarget(input.userId, input.msisdn);
    const verified = await checkOtp(msisdn, input.otp, 'SUBSCRIBE', user.id);
    // Whoever answered must be the subscriber we know. A different id means a different person.
    sameSubscriber(user, verified);
    const subscriberId = verified.subscriberId ?? user.subscriberId;
    if (!subscriberId) {
      deps.log.warn({ subscriber: maskAddress(msisdn) }, 'otp verify returned no subscriber id');
      throw new AuthError('SERVICE_TROUBLE', 503);
    }
    // subscriberId and subscriptionStatus are stored exactly as returned and treated as opaque.
    const attached = await deps.stores.users.attachPhone({
      userId: user.id,
      msisdn,
      subscriberId,
      subscriptionStatus: verified.subscriptionStatus ?? null,
    });
    if (!attached) throw new AuthError('PHONE_IN_USE', 409); // another account won the race
    return { msisdn, subscriberId, subscriptionStatus: verified.subscriptionStatus ?? null };
  }

  /**
   * Family Link, step 1: a code to the dependent's own phone. The caller (the domain service) has
   * already checked that the signed-in user administers the profile.
   */
  async function requestFamilyLink(input: {
    msisdn: string;
    ip: string;
    userId: string;
    profileId: string;
  }): Promise<{ maskedPhone: string; expiresInSeconds: number }> {
    const msisdn = normalizeBdMsisdn(input.msisdn);
    if (!msisdn) throw new AuthError('NUMBER_NOT_ACCEPTED', 422);
    return sendOtp(msisdn, input.ip, 'FAMILY_LINK', {
      familyLink: { userId: input.userId, profileId: input.profileId },
    });
  }

  /**
   * Family Link, step 2: the dependent's code. Returns the subscriber id exactly as Applink gave it
   * (opaque, never shown to the app), for the domain service to store on the profile.
   */
  async function verifyFamilyLink(input: {
    msisdn: string;
    otp: string;
    profileId: string;
  }): Promise<{ msisdn: string; subscriberId: string | null }> {
    const msisdn = normalizeBdMsisdn(input.msisdn);
    if (!msisdn || !OTP_FORMAT.test(input.otp)) throw new AuthError('INVALID_INPUT', 400);
    const verified = await checkOtp(msisdn, input.otp, 'FAMILY_LINK', input.profileId);
    return { msisdn, subscriberId: verified.subscriberId ?? null };
  }

  async function issueSession(user: UserRecord): Promise<VerifiedSession> {
    const role: Role = user.accountType === 'PHARMACY' ? 'PHARMACY_OWNER' : 'FAMILY_ADMIN';
    const refresh = deps.tokens.newRefreshToken();
    await deps.stores.sessions.create({
      userId: user.id,
      refreshHash: refresh.hash,
      expiresAt: new Date(now().getTime() + REFRESH_TOKEN_TTL_MS),
    });
    const token = await deps.tokens.signAccess(
      { userId: user.id, role, isAdmin: user.isAdmin },
      now(),
    );
    return { user, role, token, refreshToken: refresh.token };
  }

  /** Rotates the refresh token. No code is sent: an expired access token must never cost one. */
  async function refresh(refreshToken: string): Promise<{ token: string; refreshToken: string }> {
    const oldHash = hashRefreshToken(refreshToken);
    const t = now();
    const session = await deps.stores.sessions.findByRefreshHash(oldHash);
    if (!session || session.revokedAt !== null || session.expiresAt <= t) {
      throw new AuthError('INVALID_REFRESH', 401);
    }
    const user = await deps.stores.users.findById(session.userId);
    if (!user) throw new AuthError('INVALID_REFRESH', 401);

    const next = deps.tokens.newRefreshToken();
    const rotated = await deps.stores.sessions.rotate(
      session.id,
      oldHash,
      next.hash,
      new Date(t.getTime() + REFRESH_TOKEN_TTL_MS),
    );
    if (!rotated) throw new AuthError('INVALID_REFRESH', 401);

    const role: Role = user.accountType === 'PHARMACY' ? 'PHARMACY_OWNER' : 'FAMILY_ADMIN';
    const token = await deps.tokens.signAccess({ userId: user.id, role, isAdmin: user.isAdmin }, t);
    return { token, refreshToken: next.token };
  }

  async function logout(refreshToken: string): Promise<void> {
    const session = await deps.stores.sessions.findByRefreshHash(hashRefreshToken(refreshToken));
    if (session) await deps.stores.sessions.revoke(session.id, now());
  }

  return {
    requestSignup,
    verifySignup,
    login,
    verifyLogin,
    confirmPassword,
    requestPasswordReset,
    verifyPasswordReset,
    requestStepUp,
    verifyStepUp,
    requestSubscription,
    verifySubscription,
    requestFamilyLink,
    verifyFamilyLink,
    refresh,
    logout,
  };
}

export type OtpService = ReturnType<typeof createOtpService>;
