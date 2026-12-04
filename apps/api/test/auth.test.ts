import type { FastifyInstance } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { ApplinkClient } from '@uposhom/applink-client';
import { createTokenService } from '../src/auth/tokens.js';
import { buildApp, type AppConfig } from '../src/app.js';
import { DEFAULT_AUTH_RATE_LIMITS } from '../src/auth/otp-service.js';
import { createMemoryStores } from '../src/stores/memory.js';
import { captureMailer } from './mail.js';

const SECRET = 'test-secret-test-secret-test-secret-123';
const EMAIL = 'rahim@example.com';
const PASSWORD = 'correct horse 9';
const FORM = { email: EMAIL, accountType: 'INDIVIDUAL', name: 'রহিম', password: PASSWORD };

/** Every Applink method throws: signing in must never reach Applink. */
const noApplink = new Proxy({} as ApplinkClient, {
  get: () =>
    vi.fn(() => {
      throw new Error('Applink must not be called during sign-up or sign-in');
    }),
});

function app(
  opts: {
    now?: () => Date;
    stores?: ReturnType<typeof createMemoryStores>;
    mail?: ReturnType<typeof captureMailer> | undefined;
    config?: Partial<AppConfig>;
  } = {},
) {
  const mail = 'mail' in opts ? opts.mail : captureMailer();
  const a = buildApp(
    { NODE_ENV: 'test', JWT_SECRET: SECRET, ...opts.config },
    {
      stores: opts.stores ?? createMemoryStores(),
      applink: noApplink,
      mailer: mail,
      ...(opts.now ? { now: opts.now } : {}),
    },
  );
  return Object.assign(a, { mail: mail! });
}
type App = ReturnType<typeof app>;

async function post(a: FastifyInstance, url: string, payload: unknown, ip = '10.0.0.1') {
  return a.inject({ method: 'POST', url, payload: payload as object, remoteAddress: ip });
}

/** Full sign-up: form, emailed code, account. Returns the session body. */
async function signUp(a: App, form: Record<string, string> = FORM) {
  const req = await post(a, '/api/v1/auth/signup/request', form);
  expect(req.statusCode, req.body).toBe(200);
  const otp = a.mail.codeFor(form['email']!);
  const ver = await post(a, '/api/v1/auth/signup/verify', { ...form, otp });
  expect(ver.statusCode, ver.body).toBe(200);
  return ver.json();
}

describe('Sign-up: name, email, password, then the emailed code', () => {
  it('emails a code, verifies it, creates the account and issues our own session', async () => {
    const a = app();
    const req = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(req.statusCode).toBe(200);
    expect(req.json()).toEqual({
      success: true,
      maskedEmail: 'ra***@example.com',
      expiresInSeconds: 600,
    });
    expect(a.mail.sent).toHaveLength(1);
    const code = a.mail.codeFor(EMAIL);
    expect(code).toMatch(/^\d{6}$/);
    // The code goes only in the email, never in the response.
    expect(req.body).not.toContain(code);

    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: code });
    expect(ver.statusCode).toBe(200);
    const body = ver.json();
    expect(body.success).toBe(true);
    expect(body.user).toMatchObject({
      email: EMAIL,
      msisdn: null,
      role: 'FAMILY_ADMIN',
      name: 'রহিম',
    });
    expect(body.token).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
    expect(body.deviceToken).toBeTruthy();
    // The password never comes back
    expect(ver.body).not.toContain(PASSWORD);
    expect(ver.body).not.toMatch(/scrypt|hash|subscriber/i);

    const claims = await createTokenService(SECRET).verifyAccess(body.token);
    expect(claims).toEqual({ userId: body.user.id, role: 'FAMILY_ADMIN', isAdmin: false });
    await a.close();
  });

  it('treats the address case-insensitively and trims it', async () => {
    const a = app();
    const body = await signUp(a, { ...FORM, email: '  Rahim@Example.COM ' });
    expect(body.user.email).toBe(EMAIL);
    const again = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(again.json().error.code).toBe('ACCOUNT_EXISTS_FAMILY');
    await a.close();
  });

  it('creates a pharmacy owner when the account type says so', async () => {
    const a = app();
    const body = await signUp(a, { ...FORM, email: 'shop@example.com', accountType: 'PHARMACY' });
    expect(body.user.role).toBe('PHARMACY_OWNER');
    await a.close();
  });

  it('one email, one account: a second sign-up of either type is refused before any email', async () => {
    const a = app();
    await signUp(a);
    const before = a.mail.sent.length;
    for (const accountType of ['INDIVIDUAL', 'PHARMACY']) {
      const again = await post(a, '/api/v1/auth/signup/request', { ...FORM, accountType });
      expect(again.statusCode).toBe(409);
      expect(again.json().error.code).toBe('ACCOUNT_EXISTS_FAMILY');
    }
    expect(a.mail.sent.length).toBe(before);
    const pharmacy = await signUp(a, {
      ...FORM,
      email: 'shop@example.com',
      accountType: 'PHARMACY',
    });
    expect(pharmacy.user.role).toBe('PHARMACY_OWNER');
    const clash = await post(a, '/api/v1/auth/signup/request', {
      ...FORM,
      email: 'shop@example.com',
    });
    expect(clash.json().error.code).toBe('ACCOUNT_EXISTS_PHARMACY');
    await a.close();
  });

  it('refuses a short password and a missing name or type', async () => {
    const a = app();
    const weak = await post(a, '/api/v1/auth/signup/request', { ...FORM, password: 'short' });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().error.code).toBe('WEAK_PASSWORD');
    for (const bad of [
      { ...FORM, name: '   ' },
      { ...FORM, accountType: 'ADMIN' },
      { email: EMAIL, password: PASSWORD },
    ]) {
      expect((await post(a, '/api/v1/auth/signup/request', bad)).statusCode).toBe(400);
    }
    expect(a.mail.sent).toHaveLength(0);
    await a.close();
  });

  it('rotates refresh tokens, rejects reuse of the old one, and logout revokes', async () => {
    const a = app();
    const { refreshToken } = await signUp(a);

    const r1 = await post(a, '/api/v1/auth/refresh', { refreshToken });
    expect(r1.statusCode).toBe(200);
    const next = r1.json();
    expect(next.refreshToken).not.toBe(refreshToken);

    expect((await post(a, '/api/v1/auth/refresh', { refreshToken })).statusCode).toBe(401);

    await post(a, '/api/v1/auth/logout', { refreshToken: next.refreshToken });
    const after = await post(a, '/api/v1/auth/refresh', { refreshToken: next.refreshToken });
    expect(after.statusCode).toBe(401);
    expect(after.json().error.code).toBe('INVALID_REFRESH');
    await a.close();
  });

  it('rejects addresses that are not emails, malformed bodies and malformed codes', async () => {
    const a = app();
    for (const email of ['rahim', 'rahim@', '@example.com', 'ra him@example.com', '01973579363']) {
      const bad = await post(a, '/api/v1/auth/signup/request', { ...FORM, email });
      expect(bad.statusCode, email).toBe(422);
      expect(bad.json().error.code, email).toBe('INVALID_EMAIL');
    }
    expect((await post(a, '/api/v1/auth/signup/request', {})).statusCode).toBe(400);
    // Only the six-digit emailed code.
    for (const otp of ['12345', '1234567', 'abcdef', '12345 ']) {
      const res = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp });
      expect(res.statusCode, otp).toBe(400);
      expect(res.json().error.code, otp).toBe('INVALID_INPUT');
    }
    await a.close();
  });

  it('rate-limits code requests per address', async () => {
    const a = app();
    for (let i = 0; i < DEFAULT_AUTH_RATE_LIMITS.otpPerNumber; i++) {
      expect((await post(a, '/api/v1/auth/signup/request', FORM, `10.0.1.${i}`)).statusCode).toBe(
        200,
      );
    }
    const limited = await post(a, '/api/v1/auth/signup/request', FORM, '10.0.1.99');
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    expect(limited.json().error.retryAfterSeconds).toBeGreaterThan(0);
    expect(a.mail.sent).toHaveLength(DEFAULT_AUTH_RATE_LIMITS.otpPerNumber);
    await a.close();
  });

  it('rate-limits code requests per IP', async () => {
    const a = app({ config: { OTP_LIMIT_PER_IP: 10 } });
    let last = 200;
    for (let i = 0; i < 11; i++) {
      last = (
        await post(
          a,
          '/api/v1/auth/signup/request',
          { ...FORM, email: `u${i}@example.com` },
          '10.9.9.9',
        )
      ).statusCode;
    }
    expect(last).toBe(429);
    await a.close();
  });

  it('takes the per-number cap from OTP_LIMIT_PER_NUMBER', async () => {
    const a = app({ config: { OTP_LIMIT_PER_NUMBER: 2 } });
    for (let i = 0; i < 2; i++) {
      expect((await post(a, '/api/v1/auth/signup/request', FORM, `10.0.2.${i}`)).statusCode).toBe(
        200,
      );
    }
    expect((await post(a, '/api/v1/auth/signup/request', FORM, '10.0.2.99')).statusCode).toBe(429);
    await a.close();
  });

  it('sends codes without a cap when AUTH_RATE_LIMITS=off', async () => {
    const a = app({ config: { AUTH_RATE_LIMITS: 'off' } });
    for (let i = 0; i < DEFAULT_AUTH_RATE_LIMITS.otpPerNumber + 5; i++) {
      const res = await post(a, '/api/v1/auth/signup/request', FORM, '10.0.3.1');
      expect(res.statusCode, res.body).toBe(200);
    }
    await a.close();
  });

  it('asks for a new code when there is no open session', async () => {
    const a = app();
    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '123456' });
    expect(ver.statusCode).toBe(410);
    expect(ver.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it('expires the code after ten minutes', async () => {
    let t = new Date('2026-11-22T10:00:00Z');
    const a = app({ now: () => t });
    await post(a, '/api/v1/auth/signup/request', FORM);
    const code = a.mail.codeFor(EMAIL);
    t = new Date(t.getTime() + 601_000);
    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: code });
    expect(ver.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it('a newer code replaces the older one', async () => {
    const a = app();
    await post(a, '/api/v1/auth/signup/request', FORM);
    const first = a.mail.codeFor(EMAIL);
    await post(a, '/api/v1/auth/signup/request', FORM);
    const second = a.mail.codeFor(EMAIL);
    if (first !== second) {
      const old = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: first });
      expect(old.json().error.code).toBe('OTP_WRONG');
    }
    const ok = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: second });
    expect(ok.statusCode).toBe(200);
    await a.close();
  });

  it('lets the user retry a wrong code, then caps attempts at five, even for the right code', async () => {
    const a = app();
    await post(a, '/api/v1/auth/signup/request', FORM);
    const code = a.mail.codeFor(EMAIL);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: wrong });
      expect(ver.statusCode).toBe(401);
      expect(ver.json().error.code).toBe('OTP_WRONG');
    }
    const sixth = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: code });
    expect(sixth.statusCode).toBe(410);
    expect(sixth.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it('a code is single use', async () => {
    const a = app();
    await signUp(a);
    const code = a.mail.codeFor(EMAIL);
    const again = await post(a, '/api/v1/auth/signup/verify', {
      ...FORM,
      email: 'other@example.com',
      otp: code,
    });
    expect(again.statusCode).toBe(410);
    await a.close();
  });

  it('reports a retry-later when the mail server refuses, and leaves no code open', async () => {
    const a = app();
    a.mail.failing = true;
    const res = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('SERVICE_TROUBLE');
    a.mail.failing = false;
    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '123456' });
    expect(ver.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it('reports a retry-later when no mailer is configured', async () => {
    const a = app({ mail: undefined });
    const res = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('SERVICE_TROUBLE');
    await a.close();
  });
});

describe('Sign-in: password, and an emailed code only on a new device', () => {
  it('a remembered device signs in with the password alone, no email', async () => {
    const a = app();
    const { deviceToken } = await signUp(a);
    const sent = a.mail.sent.length;
    const res = await post(a, '/api/v1/auth/login', {
      email: EMAIL,
      password: PASSWORD,
      deviceToken,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.otpRequired).toBe(false);
    expect(body.token).toBeTruthy();
    expect(body.user).toMatchObject({ role: 'FAMILY_ADMIN', name: 'রহিম', email: EMAIL });
    expect(a.mail.sent.length).toBe(sent);
    await a.close();
  });

  it('a new device gets a code after the right password, then is remembered', async () => {
    const a = app();
    await signUp(a);
    const first = await post(a, '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({
      success: true,
      otpRequired: true,
      maskedEmail: 'ra***@example.com',
      expiresInSeconds: 600,
    });
    const ver = await post(a, '/api/v1/auth/login/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
    });
    expect(ver.statusCode).toBe(200);
    const { deviceToken, token } = ver.json();
    expect(token).toBeTruthy();
    expect(deviceToken).toBeTruthy();

    const again = await post(a, '/api/v1/auth/login', {
      email: 'RAHIM@example.com',
      password: PASSWORD,
      deviceToken,
    });
    expect(again.json().otpRequired).toBe(false);
    await a.close();
  });

  it("another account's device token does not skip the code", async () => {
    const a = app();
    const other = await signUp(a, { ...FORM, email: 'other@example.com' });
    await signUp(a);
    const res = await post(a, '/api/v1/auth/login', {
      email: EMAIL,
      password: PASSWORD,
      deviceToken: other.deviceToken,
    });
    expect(res.json().otpRequired).toBe(true);
    await a.close();
  });

  it('no code is sent for a wrong password, and a login code cannot be asked without one', async () => {
    const a = app();
    await signUp(a);
    const sent = a.mail.sent.length;
    const wrong = await post(a, '/api/v1/auth/login', { email: EMAIL, password: 'nope-nope' });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe('WRONG_CREDENTIALS');
    expect(a.mail.sent.length).toBe(sent);
    const ver = await post(a, '/api/v1/auth/login/verify', { email: EMAIL, otp: '123456' });
    expect(ver.statusCode).toBe(410);
    await a.close();
  });

  it('an unknown email gets the same answer as a wrong password', async () => {
    const a = app();
    for (const email of ['nobody@example.com', 'not-an-email']) {
      const res = await post(a, '/api/v1/auth/login', { email, password: PASSWORD });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('WRONG_CREDENTIALS');
    }
    await a.close();
  });

  it('a sign-up code cannot be spent on sign-in', async () => {
    const stores = createMemoryStores();
    const a = app({ stores });
    // An open sign-up code for an address that then gets an account by another route is useless
    // for sign-in: purposes never mix.
    await post(a, '/api/v1/auth/signup/request', FORM);
    await stores.users.createAccount({
      email: EMAIL,
      accountType: 'INDIVIDUAL',
      name: 'x',
      passwordHash: 'scrypt$x',
    });
    const ver = await post(a, '/api/v1/auth/login/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
    });
    expect(ver.statusCode).toBe(410);
    await a.close();
  });

  it('locks the account for 15 minutes after five wrong passwords, even with the right one', async () => {
    let t = new Date('2026-11-30T10:00:00Z');
    const a = app({ now: () => t });
    const { deviceToken } = await signUp(a);
    for (let i = 0; i < 4; i++) {
      const r = await post(a, '/api/v1/auth/login', { email: EMAIL, password: `wrong-${i}xx` });
      expect(r.json().error.code).toBe('WRONG_CREDENTIALS');
    }
    const fifth = await post(a, '/api/v1/auth/login', { email: EMAIL, password: 'wrong-5xx' });
    expect(fifth.statusCode).toBe(423);
    expect(fifth.json().error).toEqual({ code: 'ACCOUNT_LOCKED', retryAfterSeconds: 900 });

    const right = await post(a, '/api/v1/auth/login', {
      email: EMAIL,
      password: PASSWORD,
      deviceToken,
    });
    expect(right.json().error.code).toBe('ACCOUNT_LOCKED');

    t = new Date(t.getTime() + 15 * 60 * 1000 + 1000);
    const after = await post(a, '/api/v1/auth/login', {
      email: EMAIL,
      password: PASSWORD,
      deviceToken,
    });
    expect(after.statusCode).toBe(200);
    expect(after.json().otpRequired).toBe(false);
    await a.close();
  });

  it('a right password resets the wrong-password count', async () => {
    const a = app();
    const { deviceToken } = await signUp(a);
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) {
        await post(a, '/api/v1/auth/login', { email: EMAIL, password: `wrong-${i}xx` });
      }
      const ok = await post(a, '/api/v1/auth/login', {
        email: EMAIL,
        password: PASSWORD,
        deviceToken,
      });
      expect(ok.statusCode).toBe(200);
    }
    await a.close();
  });

  it('an account with no password yet is told to set one', async () => {
    const stores = createMemoryStores();
    await stores.users.upsertVerified({
      msisdn: '8801973579363',
      email: EMAIL,
      accountType: 'INDIVIDUAL',
      subscriberId: null,
      subscriptionStatus: null,
    });
    const a = app({ stores });
    const res = await post(a, '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('PASSWORD_NOT_SET');
    await a.close();
  });
});

describe('Forgot password: emailed code, then a new password', () => {
  it('sets the new password, signs out every other session and device, remembers this one', async () => {
    const a = app();
    const old = await signUp(a);
    const req = await post(a, '/api/v1/auth/password/reset/request', { email: EMAIL });
    expect(req.statusCode).toBe(200);
    expect(req.json().maskedEmail).toBe('ra***@example.com');

    const ver = await post(a, '/api/v1/auth/password/reset/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
      password: 'a brand new one',
    });
    expect(ver.statusCode).toBe(200);
    const fresh = ver.json();
    expect(fresh.deviceToken).toBeTruthy();

    // The old refresh token and the old device are gone.
    expect(
      (await post(a, '/api/v1/auth/refresh', { refreshToken: old.refreshToken })).statusCode,
    ).toBe(401);
    const oldPw = await post(a, '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
    expect(oldPw.json().error.code).toBe('WRONG_CREDENTIALS');
    const oldDevice = await post(a, '/api/v1/auth/login', {
      email: EMAIL,
      password: 'a brand new one',
      deviceToken: old.deviceToken,
    });
    expect(oldDevice.json().otpRequired).toBe(true);
    const thisDevice = await post(a, '/api/v1/auth/login', {
      email: EMAIL,
      password: 'a brand new one',
      deviceToken: fresh.deviceToken,
    });
    expect(thisDevice.json().otpRequired).toBe(false);
    await a.close();
  });

  it('lets an account with no password set its first one', async () => {
    const stores = createMemoryStores();
    await stores.users.upsertVerified({
      msisdn: '8801973579363',
      email: EMAIL,
      accountType: 'PHARMACY',
      subscriberId: null,
      subscriptionStatus: null,
    });
    const a = app({ stores });
    await post(a, '/api/v1/auth/password/reset/request', { email: EMAIL });
    const ver = await post(a, '/api/v1/auth/password/reset/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
      password: PASSWORD,
    });
    expect(ver.statusCode).toBe(200);
    expect(ver.json().user.role).toBe('PHARMACY_OWNER');
    await a.close();
  });

  it('clears a lockout', async () => {
    const a = app();
    await signUp(a);
    for (let i = 0; i < 5; i++) {
      await post(a, '/api/v1/auth/login', { email: EMAIL, password: `wrong-${i}xx` });
    }
    await post(a, '/api/v1/auth/password/reset/request', { email: EMAIL });
    await post(a, '/api/v1/auth/password/reset/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
      password: 'a brand new one',
    });
    const res = await post(a, '/api/v1/auth/login', { email: EMAIL, password: 'a brand new one' });
    expect(res.statusCode).toBe(200);
    await a.close();
  });

  it('sends no email for an address with no account, and refuses a short new password', async () => {
    const a = app();
    const none = await post(a, '/api/v1/auth/password/reset/request', { email: EMAIL });
    expect(none.statusCode).toBe(404);
    expect(none.json().error.code).toBe('NO_ACCOUNT');
    expect(a.mail.sent).toHaveLength(0);

    await signUp(a);
    await post(a, '/api/v1/auth/password/reset/request', { email: EMAIL });
    const weak = await post(a, '/api/v1/auth/password/reset/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
      password: 'short',
    });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().error.code).toBe('WEAK_PASSWORD');
    await a.close();
  });

  it('a sign-in code cannot reset the password', async () => {
    const a = app();
    await signUp(a);
    await post(a, '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
    const ver = await post(a, '/api/v1/auth/password/reset/verify', {
      email: EMAIL,
      otp: a.mail.codeFor(EMAIL),
      password: 'a brand new one',
    });
    expect(ver.statusCode).toBe(410);
    await a.close();
  });
});

describe('Confirm password: unlocking a phone locked to one family member', () => {
  const confirm = (a: FastifyInstance, token: string | null, password: unknown) =>
    a.inject({
      method: 'POST',
      url: '/api/v1/auth/password/confirm',
      payload: { password } as object,
      ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    });

  it('accepts the signed-in user own password, with no code sent', async () => {
    const a = app();
    const { token } = await signUp(a);
    const mailsBefore = a.mail.sent.length;
    const res = await confirm(a, token, PASSWORD);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ success: true });
    expect(a.mail.sent.length).toBe(mailsBefore);
    await a.close();
  });

  it('refuses a wrong password, and locks after five like sign-in does', async () => {
    const a = app();
    const { token } = await signUp(a);
    for (let i = 0; i < 4; i++) {
      const res = await confirm(a, token, 'wrong password 1');
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('WRONG_CREDENTIALS');
    }
    const fifth = await confirm(a, token, 'wrong password 1');
    expect(fifth.statusCode).toBe(423);
    expect(fifth.json().error.code).toBe('ACCOUNT_LOCKED');
    // Locked: even the right password waits.
    expect((await confirm(a, token, PASSWORD)).statusCode).toBe(423);
    await a.close();
  });

  it('needs a signed-in user and a password', async () => {
    const a = app();
    const { token } = await signUp(a);
    expect((await confirm(a, null, PASSWORD)).statusCode).toBe(401);
    expect((await confirm(a, token, '')).statusCode).toBe(400);
    await a.close();
  });
});

describe('FAMILY_PHONE_LINKING: whether the app offers a second number', () => {
  const circle = async (a: FastifyInstance, token: string) =>
    (
      await a.inject({
        method: 'GET',
        url: '/api/v1/circles',
        headers: { authorization: `Bearer ${token}` },
      })
    ).json();

  it('is off by default', async () => {
    const a = app();
    const { token } = await signUp(a);
    expect((await circle(a, token)).circle.phoneLinking).toBe(false);
    await a.close();
  });

  it('is on when the server says so', async () => {
    const a = app({ config: { FAMILY_PHONE_LINKING: 'on' } });
    const { token } = await signUp(a);
    expect((await circle(a, token)).circle.phoneLinking).toBe(true);
    await a.close();
  });
});
