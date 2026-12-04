import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const STEP_UP_TOKEN_TTL_SECONDS = 5 * 60;
export const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/** FAMILY_MEMBER: a family member's connected phone (domain/members.ts). Its subject is `mdv_...`. */
export type Role = 'FAMILY_ADMIN' | 'PHARMACY_OWNER' | 'FAMILY_MEMBER';
const ROLES: ReadonlySet<unknown> = new Set<Role>(['FAMILY_ADMIN', 'PHARMACY_OWNER', 'FAMILY_MEMBER']);

export interface AccessClaims {
  userId: string;
  role: Role;
  isAdmin: boolean;
}

/**
 * Access JWTs (15 minutes) and opaque rotating refresh tokens (90 days, stored hashed).
 * The token never carries the Applink subscriberId or the phone number.
 */
export function createTokenService(secret: string, clockNow: () => Date = () => new Date()) {
  const key = new TextEncoder().encode(secret);

  return {
    async signAccess(claims: AccessClaims, now: Date = clockNow()): Promise<string> {
      return new SignJWT({ role: claims.role, adm: claims.isAdmin })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(claims.userId)
        .setIssuedAt(Math.floor(now.getTime() / 1000))
        .setExpirationTime(Math.floor(now.getTime() / 1000) + ACCESS_TOKEN_TTL_SECONDS)
        .sign(key);
    },

    /** Returns the claims, or null for anything invalid or expired. */
    async verifyAccess(token: string): Promise<AccessClaims | null> {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
          currentDate: clockNow(),
        });
        const role = payload['role'];
        if (!payload.sub || !ROLES.has(role)) return null;
        // A member phone's token is only ever for an `mdv_` subject, and never an admin.
        const member = role === 'FAMILY_MEMBER';
        if (member !== payload.sub.startsWith('mdv_')) return null;
        return { userId: payload.sub, role: role as Role, isAdmin: !member && payload['adm'] === true };
      } catch {
        return null;
      }
    },

    /** Short-lived proof that the user just re-verified their phone. Not usable as an access token. */
    async signStepUp(userId: string, now: Date = clockNow()): Promise<string> {
      return new SignJWT({ stp: true })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setIssuedAt(Math.floor(now.getTime() / 1000))
        .setExpirationTime(Math.floor(now.getTime() / 1000) + STEP_UP_TOKEN_TTL_SECONDS)
        .sign(key);
    },

    /** The user id a valid step-up token was issued to, or null. */
    async verifyStepUp(token: string): Promise<string | null> {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
          currentDate: clockNow(),
        });
        return payload.sub && payload['stp'] === true ? payload.sub : null;
      } catch {
        return null;
      }
    },

    newRefreshToken(): { token: string; hash: string } {
      const token = randomBytes(32).toString('base64url');
      return { token, hash: hashRefreshToken(token) };
    },
  };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export type TokenService = ReturnType<typeof createTokenService>;
