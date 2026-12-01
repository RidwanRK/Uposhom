import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTokenService } from '../src/auth/tokens.js';
import { buildApp, type AppConfig } from '../src/app.js';
import { DEFAULT_AUTH_RATE_LIMITS } from '../src/auth/otp-service.js';
import { createMemoryStores } from '../src/stores/memory.js';
import { startMockApplink, type MockApplink } from './helpers.js';

const SECRET = 'test-secret-test-secret-test-secret-123';
const MSISDN = '01973579363';
const PASSWORD = 'correct horse 9';
const FORM = { msisdn: MSISDN, accountType: 'INDIVIDUAL', name: 'রহিম', password: PASSWORD };

let mock: MockApplink;
beforeAll(async () => {
  mock = await startMockApplink(18090);
});
afterAll(() => mock.stop());

function app(
  opts: {
    applink?: ReturnType<MockApplink['client']> | undefined;
    now?: () => Date;
    stores?: ReturnType<typeof createMemoryStores>;
    config?: Partial<AppConfig>;
  } = {},
) {
  return buildApp(
    { NODE_ENV: 'test', JWT_SECRET: SECRET, ...opts.config },
    {
      stores: opts.stores ?? createMemoryStores(),
      applink: 'applink' in opts ? opts.applink : mock.client(),
      ...(opts.now ? { now: opts.now } : {}),
    },
  );
}

async function post(a: FastifyInstance, url: string, payload: unknown, ip = '10.0.0.1') {
  return a.inject({ method: 'POST', url, payload: payload as object, remoteAddress: ip });
}

/** Full sign-up: form, code, account. Returns the session body. */
async function signUp(a: FastifyInstance, form: Record<string, string> = FORM) {
  const req = await post(a, '/api/v1/auth/signup/request', form);
  expect(req.statusCode, req.body).toBe(200);
  const ver = await post(a, '/api/v1/auth/signup/verify', { ...form, otp: '12345' });
  expect(ver.statusCode, ver.body).toBe(200);
  return ver.json();
}

describe('Sign-up: name, phone, password, then the SMS code', () => {
  it('sends a code, verifies it, creates the account and issues our own session', async () => {
    const a = app();
    const req = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(req.statusCode).toBe(200);
    expect(req.json()).toEqual({
      success: true,
      maskedPhone: '019****9363',
      expiresInSeconds: 300,
    });
    // referenceNo never reaches the app
    expect(req.body).not.toMatch(/reference/i);

    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '12345' });
    expect(ver.statusCode).toBe(200);
    const body = ver.json();
    expect(body.success).toBe(true);
    expect(body.user).toMatchObject({
      msisdn: '8801973579363',
      role: 'FAMILY_ADMIN',
      name: 'রহিম',
    });
    expect(body.token).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
    expect(body.deviceToken).toBeTruthy();
    // subscriberId is opaque and stays server-side; the password never comes back
    expect(ver.body).not.toMatch(/subscriber/i);
    expect(ver.body).not.toContain(PASSWORD);
    expect(ver.body).not.toMatch(/scrypt|hash/i);

    const claims = await createTokenService(SECRET).verifyAccess(body.token);
    expect(claims).toEqual({ userId: body.user.id, role: 'FAMILY_ADMIN', isAdmin: false });
    expect(await mock.badRequests()).toEqual([]);
    await a.close();
  });

  it('creates a pharmacy owner when the account type says so', async () => {
    const a = app();
    const body = await signUp(a, { ...FORM, msisdn: '01811111111', accountType: 'PHARMACY' });
    expect(body.user.role).toBe('PHARMACY_OWNER');
    await a.close();
  });

  it('one number, one account: a second sign-up of either type is refused before any SMS', async () => {
    const stores = createMemoryStores();
    const a = app({ stores });
    await signUp(a);
    for (const accountType of ['INDIVIDUAL', 'PHARMACY']) {
      const again = await post(a, '/api/v1/auth/signup/request', { ...FORM, accountType });
      expect(again.statusCode).toBe(409);
      expect(again.json().error.code).toBe('ACCOUNT_EXISTS_FAMILY');
    }
    const pharmacy = await signUp(a, { ...FORM, msisdn: '01822222222', accountType: 'PHARMACY' });
    expect(pharmacy.user.role).toBe('PHARMACY_OWNER');
    const clash = await post(a, '/api/v1/auth/signup/request', { ...FORM, msisdn: '01822222222' });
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
      { msisdn: MSISDN, password: PASSWORD },
    ]) {
      expect((await post(a, '/api/v1/auth/signup/request', bad)).statusCode).toBe(400);
    }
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

  it('rejects numbers that are not Bangladeshi mobiles and malformed bodies', async () => {
    const a = app();
    const bad = await post(a, '/api/v1/auth/signup/request', { ...FORM, msisdn: '12345' });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('NUMBER_NOT_ACCEPTED');
    expect((await post(a, '/api/v1/auth/signup/request', {})).statusCode).toBe(400);
    expect(
      (await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: 'abcdef' })).statusCode,
    ).toBe(400);
    // Only the five-digit code from the SMS: 4, 6, 7 or 8 digits are refused before Applink.
    for (const otp of ['1234', '123456', '1234567', '12345678', '1234 ']) {
      const res = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp });
      expect(res.statusCode, otp).toBe(400);
      expect(res.json().error.code, otp).toBe('INVALID_INPUT');
    }
    await a.close();
  });

  it('rate-limits OTP requests per number', async () => {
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
    await a.close();
  });

  it('rate-limits OTP requests per IP', async () => {
    const a = app({ config: { OTP_LIMIT_PER_IP: 10 } });
    let last = 200;
    for (let i = 0; i < 11; i++) {
      last = (
        await post(
          a,
          '/api/v1/auth/signup/request',
          { ...FORM, msisdn: `0171000000${i}`.slice(0, 11) },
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
    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '12345' });
    expect(ver.statusCode).toBe(410);
    expect(ver.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it('expires our session after five minutes, whatever Applink says', async () => {
    let t = new Date('2026-11-22T10:00:00Z');
    const a = app({ now: () => t });
    await post(a, '/api/v1/auth/signup/request', FORM);
    t = new Date(t.getTime() + 301_000);
    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '12345' });
    expect(ver.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it('lets the user retry a wrong code on the same session, then caps attempts at five', async () => {
    const a = app({ applink: mock.clientWithVerifyFailure('E1850') });
    await post(a, '/api/v1/auth/signup/request', FORM);
    for (let i = 0; i < 5; i++) {
      const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '00000' });
      expect(ver.statusCode).toBe(401);
      expect(ver.json().error.code).toBe('OTP_WRONG');
    }
    const sixth = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '00000' });
    expect(sixth.statusCode).toBe(410);
    expect(sixth.json().error.code).toBe('OTP_EXPIRED');
    await a.close();
  });

  it.each([
    ['E1851', 410, 'OTP_EXPIRED'],
    ['E1855', 410, 'OTP_EXPIRED'],
    ['E1856', 503, 'SERVICE_TROUBLE'],
    ['E1603', 503, 'SERVICE_TROUBLE'],
  ])('maps Applink %s on verify to %s/%s, never a raw code', async (code, status, mapped) => {
    const a = app({ applink: mock.clientWithVerifyFailure(code) });
    await post(a, '/api/v1/auth/signup/request', FORM);
    const ver = await post(a, '/api/v1/auth/signup/verify', { ...FORM, otp: '12345' });
    expect(ver.statusCode).toBe(status);
    expect(ver.json().error.code).toBe(mapped);
    expect(ver.body).not.toContain(code);
    await a.close();
  });

  it.each([
    ['E1317', 422, 'NUMBER_NOT_ACCEPTED'],
    ['E1342', 403, 'NUMBER_BLOCKED'],
    ['E1343', 403, 'NOT_ON_TEST_LIST'],
    ['E1603', 503, 'SERVICE_TROUBLE'],
  ])('maps Applink %s on request to %s/%s', async (code, status, mapped) => {
    const a = app({ applink: mock.client(`/fail-${code}`) });
    const res = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(res.statusCode).toBe(status);
    expect(res.json().error.code).toBe(mapped);
    await a.close();
  });

  it('reports a retry-later when OTP is not enabled yet (no credentials)', async () => {
    const a = app({ applink: undefined });
    const res = await post(a, '/api/v1/auth/signup/request', FORM);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('SERVICE_TROUBLE');
    await a.close();
  });
});

describe('Sign-in: password, and a code only on a new device', () => {
  it('a remembered device signs in with the password alone, no SMS', async () => {
    const a = app();
    const { deviceToken } = await signUp(a);
    const res = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: PASSWORD,
      deviceToken,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.otpRequired).toBe(false);
    expect(body.token).toBeTruthy();
    expect(body.user).toMatchObject({ role: 'FAMILY_ADMIN', name: 'রহিম' });
    await a.close();
  });

  it('a new device gets a code after the right password, then is remembered', async () => {
    const a = app();
    await signUp(a);
    const first = await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: PASSWORD });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({
      success: true,
      otpRequired: true,
      maskedPhone: '019****9363',
      expiresInSeconds: 300,
    });
    const ver = await post(a, '/api/v1/auth/login/verify', { msisdn: MSISDN, otp: '12345' });
    expect(ver.statusCode).toBe(200);
    const { deviceToken, token } = ver.json();
    expect(token).toBeTruthy();
    expect(deviceToken).toBeTruthy();

    const again = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: PASSWORD,
      deviceToken,
    });
    expect(again.json().otpRequired).toBe(false);
    await a.close();
  });

  it("another account's device token does not skip the code", async () => {
    const a = app();
    const other = await signUp(a, { ...FORM, msisdn: '01822222222' });
    await signUp(a);
    const res = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: PASSWORD,
      deviceToken: other.deviceToken,
    });
    expect(res.json().otpRequired).toBe(true);
    await a.close();
  });

  it('no code is sent for a wrong password, and a login code cannot be asked without one', async () => {
    const a = app();
    await signUp(a);
    const wrong = await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: 'nope-nope' });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe('WRONG_CREDENTIALS');
    const ver = await post(a, '/api/v1/auth/login/verify', { msisdn: MSISDN, otp: '12345' });
    expect(ver.statusCode).toBe(410);
    await a.close();
  });

  it('an unknown number gets the same answer as a wrong password', async () => {
    const a = app();
    const res = await post(a, '/api/v1/auth/login', { msisdn: '01799999999', password: PASSWORD });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('WRONG_CREDENTIALS');
    await a.close();
  });

  it('a sign-up code cannot be spent on sign-in', async () => {
    const a = app();
    await post(a, '/api/v1/auth/signup/request', FORM);
    const ver = await post(a, '/api/v1/auth/login/verify', { msisdn: MSISDN, otp: '12345' });
    expect(ver.statusCode).toBe(410);
    await a.close();
  });

  it('locks the account for 15 minutes after five wrong passwords, even with the right one', async () => {
    let t = new Date('2026-11-30T10:00:00Z');
    const a = app({ now: () => t });
    const { deviceToken } = await signUp(a);
    for (let i = 0; i < 4; i++) {
      const r = await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: `wrong-${i}xx` });
      expect(r.json().error.code).toBe('WRONG_CREDENTIALS');
    }
    const fifth = await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: 'wrong-5xx' });
    expect(fifth.statusCode).toBe(423);
    expect(fifth.json().error).toEqual({ code: 'ACCOUNT_LOCKED', retryAfterSeconds: 900 });

    const right = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: PASSWORD,
      deviceToken,
    });
    expect(right.json().error.code).toBe('ACCOUNT_LOCKED');

    t = new Date(t.getTime() + 15 * 60 * 1000 + 1000);
    const after = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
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
        await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: `wrong-${i}xx` });
      }
      const ok = await post(a, '/api/v1/auth/login', {
        msisdn: MSISDN,
        password: PASSWORD,
        deviceToken,
      });
      expect(ok.statusCode).toBe(200);
    }
    await a.close();
  });

  it('an account from before passwords is told to set one', async () => {
    const stores = createMemoryStores();
    await stores.users.upsertVerified({
      msisdn: '8801973579363',
      accountType: 'INDIVIDUAL',
      subscriberId: null,
      subscriptionStatus: null,
    });
    const a = app({ stores });
    const res = await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: PASSWORD });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('PASSWORD_NOT_SET');
    await a.close();
  });
});

describe('Forgot password: code, then a new password', () => {
  it('sets the new password, signs out every other session and device, remembers this one', async () => {
    const a = app();
    const old = await signUp(a);
    const req = await post(a, '/api/v1/auth/password/reset/request', { msisdn: MSISDN });
    expect(req.statusCode).toBe(200);
    expect(req.json().maskedPhone).toBe('019****9363');

    const ver = await post(a, '/api/v1/auth/password/reset/verify', {
      msisdn: MSISDN,
      otp: '12345',
      password: 'a brand new one',
    });
    expect(ver.statusCode).toBe(200);
    const fresh = ver.json();
    expect(fresh.deviceToken).toBeTruthy();

    // The old refresh token and the old device are gone.
    expect(
      (await post(a, '/api/v1/auth/refresh', { refreshToken: old.refreshToken })).statusCode,
    ).toBe(401);
    const oldPw = await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: PASSWORD });
    expect(oldPw.json().error.code).toBe('WRONG_CREDENTIALS');
    const oldDevice = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: 'a brand new one',
      deviceToken: old.deviceToken,
    });
    expect(oldDevice.json().otpRequired).toBe(true);
    const thisDevice = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: 'a brand new one',
      deviceToken: fresh.deviceToken,
    });
    expect(thisDevice.json().otpRequired).toBe(false);
    await a.close();
  });

  it('lets an account from before passwords set its first one', async () => {
    const stores = createMemoryStores();
    await stores.users.upsertVerified({
      msisdn: '8801973579363',
      accountType: 'PHARMACY',
      subscriberId: null,
      subscriptionStatus: null,
    });
    const a = app({ stores });
    await post(a, '/api/v1/auth/password/reset/request', { msisdn: MSISDN });
    const ver = await post(a, '/api/v1/auth/password/reset/verify', {
      msisdn: MSISDN,
      otp: '12345',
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
      await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: `wrong-${i}xx` });
    }
    await post(a, '/api/v1/auth/password/reset/request', { msisdn: MSISDN });
    await post(a, '/api/v1/auth/password/reset/verify', {
      msisdn: MSISDN,
      otp: '12345',
      password: 'a brand new one',
    });
    const res = await post(a, '/api/v1/auth/login', {
      msisdn: MSISDN,
      password: 'a brand new one',
    });
    expect(res.statusCode).toBe(200);
    await a.close();
  });

  it('sends no SMS for a number with no account, and refuses a short new password', async () => {
    const a = app();
    const none = await post(a, '/api/v1/auth/password/reset/request', { msisdn: MSISDN });
    expect(none.statusCode).toBe(404);
    expect(none.json().error.code).toBe('NO_ACCOUNT');

    await signUp(a);
    await post(a, '/api/v1/auth/password/reset/request', { msisdn: MSISDN });
    const weak = await post(a, '/api/v1/auth/password/reset/verify', {
      msisdn: MSISDN,
      otp: '12345',
      password: 'short',
    });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().error.code).toBe('WEAK_PASSWORD');
    await a.close();
  });

  it('a sign-in code cannot reset the password', async () => {
    const a = app();
    await signUp(a);
    await post(a, '/api/v1/auth/login', { msisdn: MSISDN, password: PASSWORD });
    const ver = await post(a, '/api/v1/auth/password/reset/verify', {
      msisdn: MSISDN,
      otp: '12345',
      password: 'a brand new one',
    });
    expect(ver.statusCode).toBe(410);
    await a.close();
  });
});
