/**
 * A family member's own phone (Master Plan: one account per family, many phones).
 *
 * The admin makes a one-time 6-digit code on the member's page. The member types it on their own
 * phone and that phone is signed in as a "member device": no email, password or number. Its access
 * token's subject is the device id (`mdv_...`, role FAMILY_MEMBER).
 *
 * What it may do is limited twice:
 *  - the auth guard lets it call only a short list of routes (auth/guard.ts, MEMBER_ROUTES);
 *  - the domain store answers `roleOf` / `listForUser` for it from this table (scopeForMembers):
 *    CAREGIVER on its own profile (so it can mark its own doses), VIEWER on each profile the admin
 *    allowed, nothing on any other. Every existing access check then applies unchanged.
 * Removing the device (or the profile) ends it at once: the next request sees no profiles.
 */
import { createHash, randomInt, randomUUID } from 'node:crypto';
import {
  MEMBER_CODE_MINUTES,
  type CreateMemberCodeResponse,
  type LinkRole,
  type MemberDevice,
} from '@uposhom/shared';
import { REFRESH_TOKEN_TTL_MS, hashRefreshToken, type TokenService } from '../auth/tokens.js';
import type { RateLimitStore } from '../stores/types.js';
import { DomainError } from './errors.js';
import type { DomainStore, MemberDeviceRecord, ProfileRecord } from './types.js';

export const MEMBER_PREFIX = 'mdv_';
/** Code tries per IP per 15 minutes: a million codes, so guessing one live code is hopeless. */
export const MEMBER_PAIR_TRIES = 10;
const PAIR_WINDOW_MS = 15 * 60 * 1000;

export const isMemberPrincipal = (id: string): boolean => id.startsWith(MEMBER_PREFIX);

const pairHash = (code: string) => createHash('sha256').update(`member-pair:${code}`).digest('hex');

/** A paired device, or null (unknown, removed, or still waiting for its code). */
async function liveDevice(store: DomainStore, id: string): Promise<MemberDeviceRecord | null> {
  const d = await store.memberDevices.findById(id);
  return d && d.pairedAt ? d : null;
}

/**
 * The store as a member device sees it: its own profile and the allowed ones, nothing else. Users
 * are untouched. Wrap the store once and give the wrapped one to every service.
 */
export function scopeForMembers(store: DomainStore): DomainStore {
  const base = store.profiles;
  async function scope(id: string): Promise<Array<{ profile: ProfileRecord; role: LinkRole }>> {
    const d = await liveDevice(store, id);
    if (!d) return [];
    const own = await base.findById(d.profileId);
    if (!own) return [];
    const out: Array<{ profile: ProfileRecord; role: LinkRole }> = [
      { profile: own, role: 'CAREGIVER' },
    ];
    for (const pid of d.alsoSees) {
      const p = pid === own.id ? null : await base.findById(pid);
      // Only members of the same family, even if the list was tampered with.
      if (p && p.circleId === own.circleId) out.push({ profile: p, role: 'VIEWER' });
    }
    return out;
  }
  return {
    ...store,
    profiles: {
      ...base,
      async listForUser(userId) {
        return isMemberPrincipal(userId) ? scope(userId) : base.listForUser(userId);
      },
      async roleOf(userId, profileId) {
        if (!isMemberPrincipal(userId)) return base.roleOf(userId, profileId);
        return (await scope(userId)).find((x) => x.profile.id === profileId)?.role ?? null;
      },
    },
  };
}

export interface MemberServiceDeps {
  /** The member-scoped store (scopeForMembers). */
  store: DomainStore;
  tokens: TokenService;
  rateLimit: RateLimitStore;
  now: () => Date;
}

export function createMemberService(deps: MemberServiceDeps) {
  const { store } = deps;

  const dto = (d: MemberDeviceRecord): MemberDevice => ({
    id: d.id,
    status: d.pairedAt ? 'CONNECTED' : 'PENDING',
    alsoSees: d.alsoSees,
    createdAt: d.createdAt.toISOString(),
    pairedAt: d.pairedAt?.toISOString() ?? null,
    lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
  });

  /** Only an admin of the member's profile manages their phones. Members never are. */
  async function adminOf(userId: string, profileId: string): Promise<ProfileRecord> {
    if (isMemberPrincipal(userId)) throw new DomainError('FORBIDDEN', 403);
    const role = await store.profiles.roleOf(userId, profileId);
    const profile = role ? await store.profiles.findById(profileId) : null;
    if (!role || !profile) throw new DomainError('NOT_FOUND', 404);
    if (role !== 'ADMIN') throw new DomainError('FORBIDDEN', 403);
    return profile;
  }

  /** The other members this phone may see: profiles of the same family the admin can see too. */
  async function checkAlsoSees(userId: string, own: ProfileRecord, ids: string[]) {
    const out: string[] = [];
    for (const id of new Set(ids)) {
      if (id === own.id) continue;
      const p = await store.profiles.findById(id);
      const role = p ? await store.profiles.roleOf(userId, id) : null;
      if (!p || !role || p.circleId !== own.circleId) {
        throw new DomainError('INVALID_INPUT', 400, { message: 'ALSO_SEES' });
      }
      out.push(id);
    }
    return out;
  }

  async function deviceOfAdmin(userId: string, deviceId: string) {
    const d = await store.memberDevices.findById(deviceId);
    if (!d) throw new DomainError('NOT_FOUND', 404);
    const profile = await adminOf(userId, d.profileId);
    return { device: d, profile };
  }

  /** POST /profiles/:id/member-devices: a new code. An unused older code stops working. */
  async function createCode(
    userId: string,
    profileId: string,
    alsoSees: string[],
  ): Promise<CreateMemberCodeResponse> {
    const profile = await adminOf(userId, profileId);
    const allowed = await checkAlsoSees(userId, profile, alsoSees);
    await store.memberDevices.removePending(profileId);
    const now = deps.now();
    const expiresAt = new Date(now.getTime() + MEMBER_CODE_MINUTES * 60 * 1000);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const hash = pairHash(code);
      // Another family's live code with the same digits: pick another.
      const clash = await store.memberDevices.findByPairHash(hash);
      if (clash && clash.pairExpiresAt && clash.pairExpiresAt > now) continue;
      if (clash) await store.memberDevices.remove(clash.id); // expired and never used
      const device: MemberDeviceRecord = {
        id: `${MEMBER_PREFIX}${randomUUID().replace(/-/g, '').slice(0, 20)}`,
        profileId,
        createdBy: userId,
        alsoSees: allowed,
        pairHash: hash,
        pairExpiresAt: expiresAt,
        refreshHash: null,
        refreshExpiresAt: null,
        pairedAt: null,
        lastSeenAt: null,
        createdAt: now,
      };
      await store.memberDevices.create(device);
      return { device: dto(device), code, expiresAt: expiresAt.toISOString() };
    }
    throw new DomainError('LIMIT_REACHED', 503);
  }

  async function list(userId: string, profileId: string): Promise<{ devices: MemberDevice[] }> {
    await adminOf(userId, profileId);
    const now = deps.now();
    const devices = (await store.memberDevices.listForProfile(profileId)).filter(
      (d) => d.pairedAt || (d.pairExpiresAt && d.pairExpiresAt > now),
    );
    return { devices: devices.map(dto) };
  }

  /** PUT /member-devices/:id: who else this phone may see. Takes effect on its next request. */
  async function update(userId: string, deviceId: string, alsoSees: string[]) {
    const { device, profile } = await deviceOfAdmin(userId, deviceId);
    const allowed = await checkAlsoSees(userId, profile, alsoSees);
    await store.memberDevices.setAlsoSees(device.id, allowed);
    return { success: true };
  }

  /** DELETE /member-devices/:id: disconnects the phone. Its next request finds nothing. */
  async function remove(userId: string, deviceId: string) {
    const { device } = await deviceOfAdmin(userId, deviceId);
    await store.memberDevices.remove(device.id);
    return { success: true };
  }

  async function session(device: MemberDeviceRecord, refreshToken: string) {
    const profile = await store.profiles.findById(device.profileId);
    if (!profile) throw new DomainError('INVALID_CODE', 401);
    const token = await deps.tokens.signAccess(
      { userId: device.id, role: 'FAMILY_MEMBER', isAdmin: false },
      deps.now(),
    );
    return {
      success: true,
      token,
      refreshToken,
      user: { id: device.id, email: null, msisdn: null, role: 'FAMILY_MEMBER' as const, name: profile.name },
      circle: null,
    };
  }

  /** POST /auth/member/pair: the member's phone types the code. No account needed. */
  async function pair(code: string, ip: string) {
    const now = deps.now();
    const hit = await deps.rateLimit.hit(`member-pair:${ip}`, MEMBER_PAIR_TRIES, PAIR_WINDOW_MS, now);
    if (!hit.allowed) throw new DomainError('RATE_LIMITED', 429);
    const hash = pairHash(code);
    const device = await store.memberDevices.findByPairHash(hash);
    if (!device || !device.pairExpiresAt || device.pairExpiresAt <= now) {
      throw new DomainError('INVALID_CODE', 401);
    }
    const refresh = deps.tokens.newRefreshToken();
    const ok = await store.memberDevices.pair(
      device.id,
      hash,
      refresh.hash,
      new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
      now,
    );
    if (!ok) throw new DomainError('INVALID_CODE', 401);
    await store.audit.record({
      actorUserId: null,
      action: 'MEMBER_PHONE_CONNECTED',
      subjectType: 'member_devices',
      subjectId: device.id,
      profileId: device.profileId,
      detail: null,
      at: now,
    });
    return session(device, refresh.token);
  }

  /** POST /auth/member/refresh: rotates the refresh token, like /auth/refresh for accounts. */
  async function refresh(refreshToken: string) {
    const now = deps.now();
    const oldHash = hashRefreshToken(refreshToken);
    const device = await store.memberDevices.findByRefreshHash(oldHash);
    if (!device || !device.refreshExpiresAt || device.refreshExpiresAt <= now) {
      throw new DomainError('INVALID_REFRESH', 401);
    }
    const next = deps.tokens.newRefreshToken();
    const expires = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
    if (!(await store.memberDevices.rotate(device.id, oldHash, next.hash, expires, now))) {
      throw new DomainError('INVALID_REFRESH', 401);
    }
    const s = await session(device, next.token);
    return { token: s.token, refreshToken: s.refreshToken };
  }

  /** POST /auth/member/logout: the member disconnects their own phone. */
  async function logout(refreshToken: string) {
    const device = await store.memberDevices.findByRefreshHash(hashRefreshToken(refreshToken));
    if (device) await store.memberDevices.remove(device.id);
    return { success: true };
  }

  /** The member's own profile and family, for GET /circles on a member phone. */
  async function ownProfileOf(deviceId: string) {
    const d = await liveDevice(store, deviceId);
    const profile = d ? await store.profiles.findById(d.profileId) : null;
    if (!profile) throw new DomainError('NOT_FOUND', 404);
    return profile;
  }

  return { createCode, list, update, remove, pair, refresh, logout, ownProfileOf };
}

export type MemberService = ReturnType<typeof createMemberService>;
