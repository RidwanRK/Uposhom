import { describe, expect, it } from 'vitest';
import { mockRequest } from './server';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const call = async (method: string, path: string, token: string | null, body?: unknown) => {
  const res = await mockRequest({ method, path, query: {}, body, token });
  return { status: res.status, json: res.json as Json };
};

describe('mock member phones', () => {
  it('pairs with a code, sees only what the admin chose, and stops on disconnect', async () => {
    const login = await call('POST', '/auth/login', null, {
      email: 'demo@uposhom.app',
      password: 'demo1234',
    });
    const admin = login.json.token as string;
    const circle = await call('GET', '/circles', admin);
    const others = (circle.json.profiles as Json[]).filter((p) => p.relationship !== 'SELF');
    expect(others.length).toBeGreaterThanOrEqual(2);
    const [member, extra] = others as [Json, Json];

    const made = await call('POST', `/profiles/${member.id}/member-devices`, admin, {
      alsoSees: [],
    });
    expect(made.status).toBe(201);
    const code = made.json.code as string;

    expect((await call('POST', '/auth/member/pair', null, { code: '12ab' })).status).toBe(400);
    const pair = await call('POST', '/auth/member/pair', null, { code });
    expect(pair.status).toBe(200);
    expect(pair.json.user.role).toBe('FAMILY_MEMBER');
    expect(pair.json.user.email).toBeNull();
    const phone = pair.json.token as string;

    // Mock only: any other six digits connect as the demo family's first member.
    const any = await call('POST', '/auth/member/pair', null, { code: '000000' });
    expect(any.status).toBe(200);
    expect(any.json.user.role).toBe('FAMILY_MEMBER');

    const seen = await call('GET', '/circles', phone);
    expect(seen.json.circle.memberProfileId).toBe(member.id);
    expect((seen.json.profiles as Json[]).map((p) => p.id)).toEqual([member.id]);

    // Blocked routes and other members.
    expect((await call('GET', '/account/settings', phone)).status).toBe(403);
    expect((await call('GET', `/profiles/${member.id}/member-devices`, phone)).status).toBe(403);
    expect(
      (await mockRequest({
        method: 'GET',
        path: '/doses/today',
        query: { profileId: extra.id },
        body: undefined,
        token: phone,
      })).status,
    ).toBe(403);

    // The admin lets it also see another member.
    const device = made.json.device.id as string;
    await call('PUT', `/member-devices/${device}`, admin, { alsoSees: [extra.id] });
    const wider = await call('GET', '/circles', phone);
    expect((wider.json.profiles as Json[]).map((p) => p.id)).toEqual([member.id, extra.id]);
    const extraDoses = await mockRequest({
      method: 'GET',
      path: '/doses/today',
      query: { profileId: extra.id },
      body: undefined,
      token: phone,
    });
    expect(extraDoses.status).toBe(200);
    // Read only: it cannot mark the other member's doses.
    const theirs = (extraDoses.json as Json).doses[0];
    if (theirs) {
      const act = await call('POST', `/doses/${theirs.id}/action`, phone, { action: 'TAKEN' });
      expect(act.status).toBe(403);
    }
    const list = await call('GET', `/profiles/${member.id}/member-devices`, admin);
    expect(list.json.devices[0].status).toBe('CONNECTED');

    // Disconnect ends access at once.
    await call('DELETE', `/member-devices/${device}`, admin);
    expect((await call('GET', '/circles', phone)).status).toBe(401);
  }, 30_000);
});
