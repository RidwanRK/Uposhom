import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPhoneCrypto } from '../src/security/phone-crypto.js';
import { createPostgresStores } from '../src/stores/postgres.js';
import { startMockApplink, type MockApplink } from './helpers.js';
import { captureMailer } from './mail.js';

/** Email sign-up, refresh and sign-in, then Premium and CaaS, end to end on Postgres. */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('email sign-up and Premium on the Postgres stores', () => {
  const schema = `t_${randomBytes(5).toString('hex')}`;
  let admin: pg.Pool;
  let pool: pg.Pool;
  let mock: MockApplink;

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: url, max: 1 });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString: url, max: 5, options: `-c search_path=${schema}` });
    await runMigrations(pool);
    mock = await startMockApplink(18092);
  });

  afterAll(async () => {
    mock.stop();
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  });

  it('signs up by email, stores only an encrypted address, and survives a restart of the API', async () => {
    const stores = createPostgresStores(pool, createPhoneCrypto(randomBytes(32).toString('hex')));
    const mail = captureMailer();
    const make = () =>
      buildApp(
        { NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(40) },
        { stores, applink: mock.client(), mailer: mail },
      );
    const post = (a: ReturnType<typeof make>, p: string, payload: object) =>
      a.inject({ method: 'POST', url: `/api/v1/auth/${p}`, payload });

    const a = make();
    const form = {
      email: 'Private.Person@Example.com',
      accountType: 'INDIVIDUAL',
      name: 'Test',
      password: 'test-password-1',
    };
    expect((await post(a, 'signup/request', form)).statusCode).toBe(200);
    // The open code is stored only as a hash, under the address's keyed hash.
    const code = mail.codeFor('private.person@example.com');
    const otpRows = JSON.stringify((await pool.query('SELECT * FROM otp_sessions')).rows);
    expect(otpRows).not.toContain(code);
    expect(otpRows).not.toMatch(/private\.person/i);

    const ver = await post(a, 'signup/verify', { ...form, otp: code });
    expect(ver.statusCode, ver.body).toBe(200);
    const body = ver.json();
    expect(body.user).toMatchObject({ email: 'private.person@example.com', msisdn: null });
    // One account per email, whatever the case.
    const again = await post(a, 'signup/request', { ...form, email: 'PRIVATE.person@example.com' });
    expect(again.json().error.code).toBe('ACCOUNT_EXISTS_FAMILY');
    await a.close();

    // A different API instance (a restart) still knows the session: that is the point of Postgres.
    const b = make();
    const refreshed = await post(b, 'refresh', { refreshToken: body.refreshToken });
    expect(refreshed.statusCode).toBe(200);
    expect((await post(b, 'refresh', { refreshToken: body.refreshToken })).statusCode).toBe(401);

    const rows = JSON.stringify((await pool.query('SELECT * FROM users')).rows);
    expect(rows).not.toMatch(/private\.person/i);
    expect(rows).not.toContain('test-password-1'); // only the scrypt hash is stored
    expect(rows).toContain('scrypt$');

    // A restart also keeps the password and the remembered device.
    const login = await post(b, 'login', {
      email: 'private.person@example.com',
      password: 'test-password-1',
      deviceToken: body.deviceToken,
    });
    expect(login.json().otpRequired).toBe(false);
    expect(await mock.badRequests()).toEqual([]);
    await b.close();
  });

  it('runs Subscription and a CaaS payment on Postgres: ledger, one grant, atomic counters', async () => {
    // The mock answers every OTP verify with the same subscriber id; real numbers each have their own.
    await pool.query('TRUNCATE users CASCADE');
    const stores = createPostgresStores(pool, createPhoneCrypto(randomBytes(32).toString('hex')));
    // The mock's debit answer does not echo our transaction id the way Applink does: patch it in.
    const echo: typeof fetch = async (input, init) => {
      const res = await fetch(input, init);
      if (!String(input).endsWith('/caas/direct/debit')) return res;
      const sent = JSON.parse(String(init?.body ?? '{}')) as { externalTrxId?: string };
      const body = (await res.json()) as Record<string, unknown>;
      return new Response(JSON.stringify({ ...body, externalTrxId: sent.externalTrxId }), {
        headers: { 'content-type': 'application/json' },
      });
    };
    const mail = captureMailer();
    const app = buildApp(
      { NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(40) },
      { stores, applink: mock.client('', echo), mailer: mail },
    );
    const call = (
      method: 'GET' | 'POST',
      url: string,
      token: string,
      payload?: object,
      headers: Record<string, string> = {},
    ) =>
      app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${token}`, ...headers },
        ...(payload ? { payload } : {}),
      });

    const form = {
      email: 'buyer@example.com',
      accountType: 'INDIVIDUAL',
      name: 'Test',
      password: 'test-password-1',
    };
    await app.inject({ method: 'POST', url: '/api/v1/auth/signup/request', payload: form });
    const signUp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup/verify',
      payload: { ...form, otp: mail.codeFor(form.email) },
    });
    const { token, user } = signUp.json();

    // Subscription (Applink OTP API): the number, consent and code request, then verify binds the
    // number, then the Premium gate on real rows. The mock answers verify with 8801416177301.
    const sent = await call('POST', '/api/v1/billing/subscription/otp/request', token, {
      msisdn: '01416177301',
      consentAccepted: true,
      consentWording: 'Pay 30 BDT monthly.',
    });
    expect(sent.statusCode, sent.body).toBe(200);
    const sub = await call('POST', '/api/v1/billing/subscription/otp/verify', token, {
      msisdn: '01416177301',
      otp: '12345',
    });
    expect(sub.json().status).toBe('ACTIVE');
    expect(await stores.users.findById(user.id)).toMatchObject({
      msisdn: '8801416177301',
      subscriberId: 'tel:8801416177301',
    });
    // The number itself is stored encrypted (phone_enc), like the email.
    const phoneEnc = (await pool.query('SELECT phone_enc FROM users WHERE id = $1', [user.id]))
      .rows[0]?.['phone_enc'];
    expect(phoneEnc).toBeTruthy();
    expect(phoneEnc).not.toContain('1416177301');
    expect((await call('GET', '/api/v1/billing/entitlements', token)).json().tier).toBe('PREMIUM');

    // CaaS: initiate, verify, then settle from the notification (partial first, then full).
    const started = await call('POST', '/api/v1/billing/caas/initiate', token, {
      purpose: 'DOCTOR_SUMMARY',
      consentWording: 'Charge 5.00 BDT.',
    });
    const { chargeId } = started.json();
    await call('POST', '/api/v1/billing/caas/verify', token, { chargeId, otp: '931204' });
    const note = (over: Record<string, string>) => ({
      externalTrxId: chargeId,
      internalTrxId: 'int-1',
      statusCode: 'S1000',
      paidAmount: '5.00',
      balanceDue: '0',
      ...over,
    });
    await app.inject({
      method: 'POST',
      url: '/api/applink/caas/charging-notification',
      payload: note({ statusCode: 'P1003', paidAmount: '2.00', balanceDue: '3.00' }),
    });
    await app.inject({
      method: 'POST',
      url: '/api/applink/caas/charging-notification',
      payload: note({}),
    });
    await vi.waitFor(async () =>
      expect((await stores.charges.get(chargeId))?.status).toBe('SETTLED'),
    );
    // The grant is written just after the charge is marked SETTLED, by the same queued job.
    await vi.waitFor(async () =>
      expect(await stores.entitlements.available(user.id, 'DOCTOR_SUMMARY')).toBe(1),
    );

    // A replay cannot grant a second credit (UNIQUE on granted_by_charge).
    await app.services.caas.handleNotification(note({}));
    expect(await stores.entitlements.available(user.id, 'DOCTOR_SUMMARY')).toBe(1);

    // Atomic counters: forty reminders race for the thirty a free account would get, Premium has 500.
    const sms = await Promise.all(
      Array.from({ length: 40 }, () => app.services.entitlements.useSms(user.id)),
    );
    expect(sms.every((r) => r.allowed)).toBe(true); // Premium
    expect(await mock.badRequests()).toEqual([]);
    await app.close();
  });
});
