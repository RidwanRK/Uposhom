import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AccessClaims, TokenService } from './tokens.js';

export interface AuthContext extends AccessClaims {
  /** The raw bearer token, only for passing to a downstream call. Never log it. */
  token: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `authenticate`. Null on routes that do not use it. */
    auth: AuthContext | null;
  }
  interface FastifyInstance {
    /** preHandler: requires a valid `Authorization: Bearer <access token>`. */
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /**
     * preHandler, after `authenticate`: requires a step-up token (header `X-Step-Up-Token`) issued
     * to the same user in the last five minutes. For removing a person, deleting data, sharing a
     * report: anything that should re-prove the phone.
     */
    requireStepUp: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

const deny = (reply: FastifyReply, status: number, code: string): FastifyReply =>
  reply.code(status).send({ success: false, error: { code } });

/**
 * Everything a family member's connected phone (role FAMILY_MEMBER) may call; anything else is
 * refused here, before any handler runs. What it may see within these is limited again by the
 * domain store (domain/members.ts): its own profile, plus the ones the admin allowed.
 */
const MEMBER_ROUTES: ReadonlySet<string> = new Set([
  'GET /api/v1/circles',
  'GET /api/v1/doses/today',
  'POST /api/v1/doses/:id/action',
  'GET /api/v1/profiles/:id/appointments',
  'GET /api/v1/profiles/:id/prescriptions',
  'GET /api/v1/prescriptions/:id',
  'GET /api/v1/reports',
  'GET /api/v1/reports/:id',
  'GET /api/v1/insights/:id',
  'GET /api/v1/drugs/search',
  'GET /api/v1/drugs/generics',
  'GET /api/v1/pharmacies',
]);

export function memberMayCall(method: string, routeUrl: string | undefined): boolean {
  return MEMBER_ROUTES.has(`${method} ${routeUrl ?? ''}`);
}

/**
 * Everything a Pharmacy account (role PHARMACY_OWNER) may call: its own store, the drug catalogue,
 * its subscription and its account. It has no family, so the family routes (circles, profiles,
 * doses, prescriptions, reports, alerts, pay-per-use) are refused here.
 */
const PHARMACY_ROUTES: ReadonlySet<string> = new Set([
  'GET /api/v1/drugs/search',
  'GET /api/v1/drugs/generics',
  'GET /api/v1/pharmacies',
  'GET /api/v1/pharmacies/me',
  'PUT /api/v1/pharmacies/me/profile',
  // the store-pin map picker's search
  'POST /api/v1/places/autocomplete',
  'POST /api/v1/places/location',
  'PUT /api/v1/pharmacies/me/stock/:drugId',
  'PUT /api/v1/pharmacies/me/stock',
  'POST /api/v1/pharmacies/me/stock/import',
  'POST /api/v1/pharmacies/me/stock/scan',
  'GET /api/v1/pharmacies/me/dashboard',
  'GET /api/v1/pharmacies/me/orders',
  'GET /api/v1/pharmacies/me/orders/:id',
  'POST /api/v1/pharmacies/me/orders/:id/respond',
  'POST /api/v1/pharmacies/me/orders/:id/decline',
  'POST /api/v1/pharmacies/me/orders/:id/dispatch',
  'POST /api/v1/pharmacies/me/orders/:id/complete',
  'POST /api/v1/pharmacies/me/orders/:id/fail',
  'POST /api/v1/devices',
  'GET /api/v1/billing/subscription/status',
  'POST /api/v1/billing/subscription/otp/request',
  'POST /api/v1/billing/subscription/otp/verify',
  'POST /api/v1/billing/subscription/unsubscribe',
  'GET /api/v1/billing/entitlements',
  'POST /api/v1/account/opt-out',
  'DELETE /api/v1/account',
  'DELETE /api/v1/account/',
  'POST /api/v1/auth/step-up/request',
  'POST /api/v1/auth/step-up/verify',
  'GET /api/v1/admin/traces',
]);

export function pharmacyMayCall(method: string, routeUrl: string | undefined): boolean {
  return PHARMACY_ROUTES.has(`${method} ${routeUrl ?? ''}`);
}

/** Decorates the app with `authenticate` and `requireStepUp`. Call before registering routes. */
export function registerAuthGuard(app: FastifyInstance, tokens: TokenService): void {
  app.decorateRequest('auth', null);

  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    const header = req.headers.authorization;
    const match = typeof header === 'string' ? /^Bearer (\S+)$/.exec(header) : null;
    const claims = match?.[1] ? await tokens.verifyAccess(match[1]) : null;
    if (!claims || !match?.[1]) return void deny(reply, 401, 'UNAUTHENTICATED');
    if (claims.role === 'FAMILY_MEMBER' && !memberMayCall(req.method, req.routeOptions.url)) {
      return void deny(reply, 403, 'FORBIDDEN');
    }
    if (claims.role === 'PHARMACY_OWNER' && !pharmacyMayCall(req.method, req.routeOptions.url)) {
      return void deny(reply, 403, 'FORBIDDEN');
    }
    req.auth = { ...claims, token: match[1] };
  });

  app.decorate('requireStepUp', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.auth) return void deny(reply, 401, 'UNAUTHENTICATED');
    const raw = req.headers['x-step-up-token'];
    const subject = typeof raw === 'string' ? await tokens.verifyStepUp(raw) : null;
    if (subject !== req.auth.userId) return void deny(reply, 403, 'STEP_UP_REQUIRED');
  });
}
