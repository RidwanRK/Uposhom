import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  authSessionResponse,
  loginBody,
  loginResponse,
  loginVerifyBody,
  otpRequestResponse,
  passwordConfirmBody,
  passwordResetRequestBody,
  passwordResetVerifyBody,
  refreshBody,
  refreshResponse,
  stepUpVerifyBody,
  signupRequestBody,
  signupVerifyBody,
  stepUpVerifyResponse,
} from '@uposhom/shared';
import { AuthError, type OtpService, type VerifiedSession } from '../auth/otp-service.js';

function sendError(reply: FastifyReply, err: AuthError): FastifyReply {
  return reply.code(err.httpStatus).send({
    success: false,
    error: {
      code: err.code,
      ...(err.retryAfterSeconds !== undefined ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
    },
  });
}

/** What the app receives for a signed-in session. Never the subscriberId or the password hash. */
function sessionBody(session: VerifiedSession) {
  return authSessionResponse.parse({
    success: true,
    token: session.token,
    refreshToken: session.refreshToken,
    user: {
      id: session.user.id,
      email: session.user.email,
      msisdn: session.user.msisdn,
      role: session.role,
      name: session.user.name,
      ...(session.user.isAdmin ? { isAdmin: true } : {}),
    },
    ...(session.deviceToken ? { deviceToken: session.deviceToken } : {}),
    // The family circle is created by the domain service (workstream B), not here.
    circle: null,
  });
}

/**
 * /api/v1/auth: email + password accounts (sign-up, sign-in, reset), step-up, refresh and logout.
 * No Applink call here: the codes at sign-up, on a new device, for a reset and for step-up are
 * emailed by us. The number is asked only when subscribing to Premium (routes/billing.ts).
 */
export function authRoutes(otp: OtpService) {
  return async function register(app: FastifyInstance): Promise<void> {
    app.setErrorHandler((err: unknown, _req, reply) => {
      if (err instanceof AuthError) return sendError(reply, err);
      app.log.error({ err: err instanceof Error ? err.name : 'unknown' }, 'auth route failed');
      return reply.code(500).send({ success: false, error: { code: 'SERVICE_TROUBLE' } });
    });

    // Sign-up: name, email and password, then the emailed code. One account per email.
    app.post('/signup/request', async (req, reply) => {
      const body = signupRequestBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      const res = await otp.requestSignup({ ...body.data, ip: req.ip });
      return reply.send(otpRequestResponse.parse({ success: true, ...res }));
    });

    app.post('/signup/verify', async (req, reply) => {
      const body = signupVerifyBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      return reply.send(sessionBody(await otp.verifySignup(body.data)));
    });

    // Sign-in: email and password; an emailed code only on a device not proven before.
    app.post('/login', async (req, reply) => {
      const body = loginBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      const res = await otp.login({ ...body.data, ip: req.ip });
      if (res.otpRequired) {
        return reply.send(
          loginResponse.parse({
            success: true,
            otpRequired: true,
            maskedEmail: res.maskedEmail,
            expiresInSeconds: res.expiresInSeconds,
          }),
        );
      }
      return reply.send(loginResponse.parse({ ...sessionBody(res), otpRequired: false }));
    });

    app.post('/login/verify', async (req, reply) => {
      const body = loginVerifyBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      return reply.send(sessionBody(await otp.verifyLogin(body.data)));
    });

    // Forgot password.
    app.post('/password/reset/request', async (req, reply) => {
      const body = passwordResetRequestBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      const res = await otp.requestPasswordReset({ email: body.data.email, ip: req.ip });
      return reply.send(otpRequestResponse.parse({ success: true, ...res }));
    });

    app.post('/password/reset/verify', async (req, reply) => {
      const body = passwordResetVerifyBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      return reply.send(sessionBody(await otp.verifyPasswordReset(body.data)));
    });

    // The signed-in user's own password again, with no code: unlocking a phone that was locked to
    // one family member. Wrong passwords count towards the sign-in lock.
    app.post('/password/confirm', { preHandler: app.authenticate }, async (req, reply) => {
      if (!req.auth) throw new AuthError('UNAUTHENTICATED', 401);
      const body = passwordConfirmBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      await otp.confirmPassword({ userId: req.auth.userId, password: body.data.password });
      return reply.send({ success: true });
    });

    // Step-up: re-prove the account before a sensitive action. The code goes to the signed-in
    // user's own email, never to one named in the request.
    app.post('/step-up/request', { preHandler: app.authenticate }, async (req, reply) => {
      if (!req.auth) throw new AuthError('UNAUTHENTICATED', 401);
      await otp.requestStepUp({ userId: req.auth.userId, ip: req.ip });
      return reply.send({ success: true });
    });

    app.post('/step-up/verify', { preHandler: app.authenticate }, async (req, reply) => {
      if (!req.auth) throw new AuthError('UNAUTHENTICATED', 401);
      const body = stepUpVerifyBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      const stepUpToken = await otp.verifyStepUp({ userId: req.auth.userId, otp: body.data.otp });
      return reply.send(stepUpVerifyResponse.parse({ stepUpToken }));
    });

    app.post('/refresh', async (req, reply) => {
      const body = refreshBody.safeParse(req.body);
      if (!body.success) throw new AuthError('INVALID_INPUT', 400);
      return reply.send(refreshResponse.parse(await otp.refresh(body.data.refreshToken)));
    });

    app.post('/logout', async (req, reply) => {
      const body = refreshBody.safeParse(req.body);
      if (body.success) await otp.logout(body.data.refreshToken);
      return reply.send({ success: true });
    });
  };
}
