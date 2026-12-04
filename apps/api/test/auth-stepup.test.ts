import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createTokenService } from '../src/auth/tokens.js';
import { createMemoryStores } from '../src/stores/memory.js';
import { captureMailer } from './mail.js';
import { fakeApplink } from './platform.js';

const SECRET = 'test-secret-test-secret-test-secret-123';
const EMAIL = 'rahim@example.com';

async function setup(opts: { now?: () => Date } = {}) {
  const stores = createMemoryStores();
  const mail = captureMailer();
  // Step-up is emailed: Applink is present, and must never be asked for a code here.
  const applink = fakeApplink();
  const app = buildApp(
    { NODE_ENV: 'test', JWT_SECRET: SECRET },
    { stores, applink, mailer: mail, ...(opts.now ? { now: opts.now } : {}) },
  );
  // A probe route standing in for a sensitive action (removing a person, deleting data...).
  app.get('/probe/plain', { preHandler: app.authenticate }, async (req) => ({
    user: req.auth?.userId,
  }));
  app.post('/probe/sensitive', { preHandler: [app.authenticate, app.requireStepUp] }, async () => ({
    done: true,
  }));
  return { app, stores, mail, applink };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const post = (
  a: FastifyInstance,
  url: string,
  payload?: object,
  headers: Record<string, string> = {},
) => a.inject({ method: 'POST', url, payload: payload ?? {}, headers });

async function signIn(t: Setup, email = EMAIL) {
  const form = { email, accountType: 'INDIVIDUAL', name: 'Test', password: 'test-password-1' };
  await post(t.app, '/api/v1/auth/signup/request', form);
  const res = await post(t.app, '/api/v1/auth/signup/verify', {
    ...form,
    otp: t.mail.codeFor(email),
  });
  const body = res.json();
  return { token: body.token as string, userId: body.user.id as string };
}

/** Asks for a step-up code and returns the one that was emailed. */
async function stepUpCode(t: Setup, token: string, email = EMAIL) {
  const res = await post(t.app, '/api/v1/auth/step-up/request', {}, bearer(token));
  expect(res.json()).toEqual({ success: true });
  return t.mail.codeFor(email);
}

const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

describe('authenticate', () => {
  it('lets a valid access token through and refuses everything else', async () => {
    const t = await setup();
    const { token, userId } = await signIn(t);

    const ok1 = await t.app.inject({ method: 'GET', url: '/probe/plain', headers: bearer(token) });
    expect(ok1.statusCode).toBe(200);
    expect(ok1.json()).toEqual({ user: userId });

    for (const headers of [
      {},
      bearer('garbage'),
      { authorization: token },
      { authorization: 'Basic abc' },
    ]) {
      const res = await t.app.inject({ method: 'GET', url: '/probe/plain', headers });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHENTICATED');
    }
    await t.app.close();
  });

  it('rejects an expired access token', async () => {
    let clock = new Date('2020-01-01T00:00:00Z');
    const t = await setup({ now: () => clock });
    const { token } = await signIn(t);
    // Advance past the 15-minute access token TTL
    clock = new Date('2020-01-01T00:16:00Z');
    const res = await t.app.inject({ method: 'GET', url: '/probe/plain', headers: bearer(token) });
    expect(res.statusCode).toBe(401);
    await t.app.close();
  });

  it('rejects a token signed with another secret', async () => {
    const { app } = await setup();
    const forged = await createTokenService('another-secret-another-secret-12345').signAccess({
      userId: 'usr_x',
      role: 'FAMILY_ADMIN',
      isAdmin: true,
    });
    const res = await app.inject({ method: 'GET', url: '/probe/plain', headers: bearer(forged) });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});

describe('step-up code (emailed)', () => {
  it('needs a signed-in user', async () => {
    const { app } = await setup();
    expect((await post(app, '/api/v1/auth/step-up/request')).statusCode).toBe(401);
    expect((await post(app, '/api/v1/auth/step-up/verify', { otp: '123456' })).statusCode).toBe(
      401,
    );
    await app.close();
  });

  it('issues a step-up token that unlocks a sensitive action, once the code is verified', async () => {
    const t = await setup();
    const { token } = await signIn(t);

    // Without the token the sensitive route is refused, even for a signed-in user.
    const refused = await post(t.app, '/probe/sensitive', {}, bearer(token));
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('STEP_UP_REQUIRED');

    const code = await stepUpCode(t, token);
    const ver = await post(t.app, '/api/v1/auth/step-up/verify', { otp: code }, bearer(token));
    expect(ver.statusCode).toBe(200);
    const { stepUpToken } = ver.json();

    const allowed = await post(
      t.app,
      '/probe/sensitive',
      {},
      { ...bearer(token), 'x-step-up-token': stepUpToken },
    );
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json()).toEqual({ done: true });
    expect(t.applink.sendSms).not.toHaveBeenCalled();
    await t.app.close();
  });

  it("sends the code to the signed-in user's own email, whatever the request says", async () => {
    const t = await setup();
    const { token } = await signIn(t);
    const before = t.mail.sent.length;
    await post(t.app, '/api/v1/auth/step-up/request', { email: 'evil@example.com' }, bearer(token));
    expect(t.mail.sent.length).toBe(before + 1);
    expect(t.mail.sent.at(-1)?.to).toBe(EMAIL);
    await t.app.close();
  });

  it('a step-up token is not an access token, and an access token is not a step-up token', async () => {
    const t = await setup();
    const { token } = await signIn(t);
    const code = await stepUpCode(t, token);
    const { stepUpToken } = (
      await post(t.app, '/api/v1/auth/step-up/verify', { otp: code }, bearer(token))
    ).json();

    const asAccess = await t.app.inject({
      method: 'GET',
      url: '/probe/plain',
      headers: bearer(stepUpToken),
    });
    expect(asAccess.statusCode).toBe(401);

    const accessAsStepUp = await post(
      t.app,
      '/probe/sensitive',
      {},
      { ...bearer(token), 'x-step-up-token': token },
    );
    expect(accessAsStepUp.statusCode).toBe(403);
    await t.app.close();
  });

  it("refuses another user's step-up token, and another user's code", async () => {
    const t = await setup();
    const a = await signIn(t, 'a@example.com');
    const b = await signIn(t, 'b@example.com');
    const codeA = await stepUpCode(t, a.token, 'a@example.com');

    // B cannot spend A's code: B has no open step-up code at all.
    const stolen = await post(
      t.app,
      '/api/v1/auth/step-up/verify',
      { otp: codeA },
      bearer(b.token),
    );
    expect(stolen.statusCode).toBe(410);

    const { stepUpToken } = (
      await post(t.app, '/api/v1/auth/step-up/verify', { otp: codeA }, bearer(a.token))
    ).json();
    const res = await post(
      t.app,
      '/probe/sensitive',
      {},
      { ...bearer(b.token), 'x-step-up-token': stepUpToken },
    );
    expect(res.statusCode).toBe(403);
    await t.app.close();
  });

  it('expires after five minutes', async () => {
    const tokens = createTokenService(SECRET);
    const sixMinutesAgo = new Date(Date.now() - 6 * 60 * 1000);
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    expect(await tokens.verifyStepUp(await tokens.signStepUp('usr_1', sixMinutesAgo))).toBeNull();
    expect(await tokens.verifyStepUp(await tokens.signStepUp('usr_1', oneMinuteAgo))).toBe('usr_1');
  });

  it('a password-reset code cannot be spent as a step-up code', async () => {
    const t = await setup();
    const { token } = await signIn(t);
    // A new PASSWORD-RESET code for the same address replaces any open session...
    await post(t.app, '/api/v1/auth/password/reset/request', { email: EMAIL });
    const resetCode = t.mail.codeFor(EMAIL);
    // ...and verifying it as a step-up code must fail.
    const res = await post(t.app, '/api/v1/auth/step-up/verify', { otp: resetCode }, bearer(token));
    expect(res.statusCode).toBe(410);
    expect(res.json().error.code).toBe('OTP_EXPIRED');
    await t.app.close();
  });

  it('an account with no email cannot ask for a step-up code', async () => {
    const t = await setup();
    const legacy = await t.stores.users.upsertVerified({
      msisdn: '8801959979376',
      accountType: 'INDIVIDUAL',
      subscriberId: null,
      subscriptionStatus: null,
    });
    const token = await createTokenService(SECRET).signAccess({
      userId: legacy.id,
      role: 'FAMILY_ADMIN',
      isAdmin: false,
    });
    const res = await post(t.app, '/api/v1/auth/step-up/request', {}, bearer(token));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EMAIL_REQUIRED');
    await t.app.close();
  });

  it('caps attempts like sign-up does, and rejects malformed codes', async () => {
    const t = await setup();
    const { token } = await signIn(t);
    const code = await stepUpCode(t, token);
    const wrong = code === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      const res = await post(t.app, '/api/v1/auth/step-up/verify', { otp: wrong }, bearer(token));
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('OTP_WRONG');
    }
    const sixth = await post(t.app, '/api/v1/auth/step-up/verify', { otp: code }, bearer(token));
    expect(sixth.statusCode).toBe(410);

    for (const otp of ['abc', '12345']) {
      const malformed = await post(t.app, '/api/v1/auth/step-up/verify', { otp }, bearer(token));
      expect(malformed.statusCode).toBe(400);
    }
    await t.app.close();
  });
});
