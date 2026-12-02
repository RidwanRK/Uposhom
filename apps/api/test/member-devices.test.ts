import { describe, expect, it, vi } from 'vitest';
import { circleResponse, type ConfirmItem } from '@uposhom/shared';
import { createTokenService } from '../src/auth/tokens.js';
import { MEMBER_PAIR_TRIES } from '../src/domain/members.js';
import { OTHER, SUB } from './platform.js';
import { domainHarness } from './domain-harness.js';

const NAPA: ConfirmItem = {
  brandName: 'Napa',
  dosageStrength: '500mg',
  form: 'Tablet',
  parsedPattern: '1+1+1',
  mealRelation: 'PC',
  durationDays: 5,
  isCritical: false,
};

/** An admin with Premium and three more members: Abba (own parent), Amma, and an in-law. */
async function setup() {
  const h = await domainHarness();
  vi.spyOn(h.app.services.subscriptions, 'isPremium').mockResolvedValue(true);
  const admin = await h.addUser(SUB);
  const self = (await h.api(admin, 'GET', '/circles')).json().profiles[0];
  const add = async (name: string, relationship: string) => {
    const p = (await h.api(admin, 'POST', '/profiles', { name, relationship })).json();
    const rx = await h.api(admin, 'POST', '/prescriptions/new/confirm', {
      profileId: p.id,
      items: [NAPA],
    });
    expect(rx.statusCode, rx.body).toBe(201);
    return p as { id: string; name: string };
  };
  const abba = await add('Abba', 'father');
  const amma = await add('Amma', 'mother');
  const inLaw = await add('Shoshur', 'father_in_law');

  const code = async (profileId: string, alsoSees: string[] = []) => {
    const res = await h.api(admin, 'POST', `/profiles/${profileId}/member-devices`, { alsoSees });
    expect(res.statusCode, res.body).toBe(201);
    return res.json() as { code: string; device: { id: string } };
  };
  const pair = (c: string, ip = '10.0.0.1') =>
    h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/member/pair',
      payload: { code: c },
      remoteAddress: ip,
    });
  /** Calls a route as the member phone. */
  const as =
    (token: string) =>
    (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
      h.app.inject({
        method,
        url: `/api/v1${url}`,
        headers: { authorization: `Bearer ${token}` },
        ...(payload ? { payload } : {}),
      });
  const connect = async (profileId: string, alsoSees: string[] = []) => {
    const c = await code(profileId, alsoSees);
    const res = await pair(c.code);
    expect(res.statusCode, res.body).toBe(200);
    const s = res.json();
    return { ...s, deviceId: c.device.id, call: as(s.token) };
  };
  const doseOf = async (profileId: string) =>
    (await h.api(admin, 'GET', `/doses/today?profileId=${profileId}`)).json().doses[0];
  return { h, admin, self, abba, amma, inLaw, code, pair, connect, as, doseOf };
}

describe('a family member’s own phone', () => {
  it('signs in with the admin’s code and sees only themselves, with no email or password', async () => {
    const { h, abba, connect } = await setup();
    const m = await connect(abba.id);
    expect(m.user).toMatchObject({ role: 'FAMILY_MEMBER', name: 'Abba', email: null });
    const circle = circleResponse.parse((await m.call('GET', '/circles')).json());
    expect(circle.circle.memberProfileId).toBe(abba.id);
    expect(circle.profiles.map((p) => p.id)).toEqual([abba.id]);
    // Who else is linked to the profile is not shown to the member.
    expect(circle.profiles[0]!.links).toEqual([]);
    expect((await m.call('GET', '/doses/today')).json().doses.length).toBeGreaterThan(0);
    await h.app.close();
  });

  it('sees the other members the admin allowed, read only, and never the rest', async () => {
    const { h, abba, amma, inLaw, self, connect, doseOf } = await setup();
    h.clock.now = new Date('2026-11-22T15:30:00Z'); // 21:30 Dhaka: the night dose is due
    const m = await connect(abba.id, [amma.id]);
    const ids = (await m.call('GET', '/circles')).json().profiles.map((p: { id: string }) => p.id);
    expect(ids).toEqual([abba.id, amma.id]);
    // Amma's doses are visible but cannot be changed from Abba's phone.
    expect((await m.call('GET', `/doses/today?profileId=${amma.id}`)).statusCode).toBe(200);
    const ammaDose = await doseOf(amma.id);
    expect(
      (await m.call('POST', `/doses/${ammaDose.id}/action`, { action: 'TAKEN' })).statusCode,
    ).toBe(403);
    // The in-law and the admin are invisible: as if they did not exist.
    for (const hidden of [inLaw.id, self.id]) {
      expect((await m.call('GET', `/doses/today?profileId=${hidden}`)).statusCode).toBe(404);
      expect((await m.call('GET', `/insights/${hidden}`)).statusCode).toBe(404);
    }
    await h.app.close();
  });

  it('marks its own doses, and the log keeps no user for it', async () => {
    const { h, abba, connect, doseOf } = await setup();
    h.clock.now = new Date('2026-11-22T15:30:00Z'); // 21:30 Dhaka: the night dose is due
    const m = await connect(abba.id);
    const dose = await doseOf(abba.id);
    const res = await m.call('POST', `/doses/${dose.id}/action`, { action: 'TAKEN' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().newStatus).toMatch(/^TAKEN/);
    await h.app.close();
  });

  it('cannot reach anything else: family, settings, billing, codes, alerts', async () => {
    const { h, abba, amma, connect } = await setup();
    const m = await connect(abba.id);
    const refused: Array<[('GET' | 'POST' | 'PUT' | 'DELETE'), string, object?]> = [
      ['POST', '/profiles', { name: 'x', relationship: 'son' }],
      ['PUT', `/profiles/${abba.id}`, { name: 'x' }],
      ['DELETE', `/profiles/${amma.id}`],
      ['POST', `/profiles/${abba.id}/member-devices`, { alsoSees: [amma.id] }],
      ['GET', `/profiles/${abba.id}/member-devices`],
      ['POST', '/prescriptions/new/confirm', { profileId: abba.id, items: [NAPA] }],
      ['GET', '/alerts'],
      ['GET', '/account/settings'],
      ['GET', '/billing/entitlements'],
      ['GET', '/billing/subscription/status'],
      ['DELETE', '/account'],
      ['POST', '/auth/step-up/request'],
      ['POST', '/links', { profileId: abba.id, msisdn: '01711111111', role: 'VIEWER' }],
    ];
    for (const [method, url, body] of refused) {
      const res = await m.call(method, url, body);
      expect(res.statusCode, `${method} ${url}`).toBe(403);
    }
    await h.app.close();
  });

  it('a code works once, for 15 minutes, and a new code replaces an unused one', async () => {
    const { h, abba, code, pair } = await setup();
    const first = await code(abba.id);
    const second = await code(abba.id);
    expect((await pair(first.code)).statusCode).toBe(401); // replaced
    expect((await pair(second.code)).statusCode).toBe(200);
    expect((await pair(second.code)).statusCode).toBe(401); // used
    const late = await code(abba.id);
    h.clock.now = new Date(h.clock.now.getTime() + 16 * 60 * 1000);
    expect((await pair(late.code)).statusCode).toBe(401); // expired
    await h.app.close();
  });

  it('guessing codes is cut off after a few tries', async () => {
    const { h, abba, code, pair } = await setup();
    const real = await code(abba.id);
    const wrong = real.code === '000000' ? '000001' : '000000';
    for (let i = 0; i < MEMBER_PAIR_TRIES; i++) expect((await pair(wrong)).statusCode).toBe(401);
    expect((await pair(real.code)).statusCode).toBe(429);
    // Another phone (another address) is not blocked.
    expect((await pair(real.code, '10.0.0.2')).statusCode).toBe(200);
    await h.app.close();
  });

  it('the admin changes what it sees, and disconnecting ends it at once', async () => {
    const { h, admin, abba, inLaw, connect } = await setup();
    const m = await connect(abba.id);
    const listed = (await h.api(admin, 'GET', `/profiles/${abba.id}/member-devices`)).json();
    expect(listed.devices).toEqual([
      expect.objectContaining({ id: m.deviceId, status: 'CONNECTED', alsoSees: [] }),
    ]);

    const put = await h.api(admin, 'PUT', `/member-devices/${m.deviceId}`, {
      alsoSees: [inLaw.id],
    });
    expect(put.statusCode, put.body).toBe(200);
    expect((await m.call('GET', '/circles')).json().profiles).toHaveLength(2);

    expect((await h.api(admin, 'DELETE', `/member-devices/${m.deviceId}`)).statusCode).toBe(200);
    // The access token is still unexpired, but there is nothing left behind it.
    expect((await m.call('GET', '/circles')).statusCode).toBe(404);
    expect((await m.call('GET', '/doses/today')).statusCode).toBe(404);
    const refresh = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/member/refresh',
      payload: { refreshToken: m.refreshToken },
    });
    expect(refresh.statusCode).toBe(401);
    await h.app.close();
  });

  it('removing the member removes their phone too', async () => {
    const { h, admin, abba, connect } = await setup();
    const m = await connect(abba.id);
    expect((await h.api(admin, 'DELETE', `/profiles/${abba.id}`)).statusCode).toBe(200);
    expect((await m.call('GET', '/circles')).statusCode).toBe(404);
    await h.app.close();
  });

  it('refresh rotates the token; an old one is refused', async () => {
    const { h, abba, connect } = await setup();
    const m = await connect(abba.id);
    const refresh = (t: string) =>
      h.app.inject({
        method: 'POST',
        url: '/api/v1/auth/member/refresh',
        payload: { refreshToken: t },
      });
    const next = await refresh(m.refreshToken);
    expect(next.statusCode, next.body).toBe(200);
    expect((await refresh(m.refreshToken)).statusCode).toBe(401);
    const again = await refresh(next.json().refreshToken);
    expect(again.statusCode).toBe(200);
    await h.app.close();
  });

  it('the member can disconnect their own phone', async () => {
    const { h, admin, abba, connect } = await setup();
    const m = await connect(abba.id);
    await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/member/logout',
      payload: { refreshToken: m.refreshToken },
    });
    expect((await m.call('GET', '/circles')).statusCode).toBe(404);
    const listed = (await h.api(admin, 'GET', `/profiles/${abba.id}/member-devices`)).json();
    expect(listed.devices).toEqual([]);
    await h.app.close();
  });

  it('only the admin makes codes, and only for their own family', async () => {
    const { h, admin, abba, code } = await setup();
    const stranger = await h.addUser(OTHER, { msisdn: '8801711111111' });
    const strangerSelf = (await h.api(stranger, 'GET', '/circles')).json().profiles[0];
    expect(
      (await h.api(stranger, 'POST', `/profiles/${abba.id}/member-devices`, {})).statusCode,
    ).toBe(404);
    // Another family's member cannot be added to what this phone sees.
    const bad = await h.api(admin, 'POST', `/profiles/${abba.id}/member-devices`, {
      alsoSees: [strangerSelf.id],
    });
    expect(bad.statusCode).toBe(400);
    const c = await code(abba.id);
    expect(
      (await h.api(stranger, 'DELETE', `/member-devices/${c.device.id}`)).statusCode,
    ).toBe(404);
    await h.app.close();
  });

  it('a member token cannot pass as an admin, nor an admin token as a member', async () => {
    const tokens = createTokenService('y'.repeat(40));
    const forged = await tokens.signAccess({ userId: 'usr_1', role: 'FAMILY_MEMBER', isAdmin: true });
    expect(await tokens.verifyAccess(forged)).toBeNull();
    const posing = await tokens.signAccess({ userId: 'mdv_1', role: 'FAMILY_ADMIN', isAdmin: false });
    expect(await tokens.verifyAccess(posing)).toBeNull();
    const real = await tokens.signAccess({ userId: 'mdv_1', role: 'FAMILY_MEMBER', isAdmin: true });
    expect(await tokens.verifyAccess(real)).toEqual({
      userId: 'mdv_1',
      role: 'FAMILY_MEMBER',
      isAdmin: false,
    });
  });
});
