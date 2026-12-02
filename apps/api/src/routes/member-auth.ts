import type { FastifyInstance } from 'fastify';
import { authSessionResponse, memberPairBody, refreshBody, refreshResponse } from '@uposhom/shared';
import { DomainError, useDomainErrors } from '../domain/errors.js';
import type { MemberService } from '../domain/members.js';

/**
 * /api/v1/auth/member: a family member's own phone signs in with the admin's one-time code, keeps
 * its session with a rotating refresh token, and can disconnect itself. No account, no password.
 */
export function memberAuthRoutes(members: MemberService) {
  return async function register(app: FastifyInstance): Promise<void> {
    useDomainErrors(app);

    app.post('/pair', async (req) => {
      const body = memberPairBody.safeParse(req.body);
      if (!body.success) throw new DomainError('INVALID_CODE', 401);
      return authSessionResponse.parse(await members.pair(body.data.code, req.ip));
    });

    app.post('/refresh', async (req) => {
      const body = refreshBody.safeParse(req.body);
      if (!body.success) throw new DomainError('INVALID_REFRESH', 401);
      return refreshResponse.parse(await members.refresh(body.data.refreshToken));
    });

    app.post('/logout', async (req) => {
      const body = refreshBody.safeParse(req.body);
      if (body.success) await members.logout(body.data.refreshToken);
      return { success: true };
    });
  };
}
