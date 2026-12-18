import { randomBytes } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ApplinkClient } from '@uposhom/applink-client';
import { createOtpService } from './auth/otp-service.js';
import { createLogMailer, createSmtpMailer, type Mailer } from './mail/mailer.js';
import { registerAuthGuard } from './auth/guard.js';
import { DEFAULT_BILLING, type BillingConfig } from './billing/config.js';
import { createTokenService } from './auth/tokens.js';
import { createApplinkFromConfig } from './applink.js';
import type { CallbackSink } from './callbacks/events.js';
import type { Config } from './config/env.js';
import type { DomainPorts } from './ports.js';
import { deliveryRates } from './domain/orders.js';
import { createDomainHooks, type DomainOptions } from './domain/register.js';
import { createMemoryQueue } from './queue/memory.js';
import type { JobQueue } from './queue/types.js';
import { createWebhookAlerter, noopAlerter, type Alerter } from './ops/alerts.js';
import { createIpLimiter, redactCallbackKey } from './ops/http-safety.js';
import { createServices, type Services } from './services/index.js';
import { applinkCallbackRoutes } from './routes/applink-callbacks.js';
import { authRoutes } from './routes/auth.js';
import { billingRoutes } from './routes/billing.js';
import { caasRoutes } from './routes/caas.js';
import { legalRoutes } from './routes/legal.js';
import { optOutRoutes } from './routes/optout.js';
import { placesRoutes } from './routes/places.js';
import { createGooglePlaces, type PlacesClient } from './places/google.js';
import { speechRoutes } from './routes/speech.js';
import { createGoogleSpeech, type SpeechClient } from './speech/google.js';
import { createMemoryStores } from './stores/memory.js';
import type { Stores } from './stores/types.js';

export type AppConfig = Pick<Config, 'NODE_ENV'> &
  Partial<
    Pick<
      Config,
      | 'APPLINK_CALLBACK_PATH_KEY'
      | 'APPLINK_APP_ID'
      | 'APPLINK_PASSWORD'
      | 'SMS_KEYWORD'
      | 'SMS_MAX_PER_SECOND'
      | 'APPLINK_SMS_SOURCE_ADDRESS'
      | 'SMS_DELIVERY_REPORTS'
      | 'ALERT_WEBHOOK_URL'
      | 'SUPPORT_EMAIL'
      | 'SUPPORT_PHONE'
      | 'JWT_SECRET'
      | 'ADMIN_EMAILS'
      | 'AUTH_RATE_LIMITS'
      | 'FAMILY_PHONE_LINKING'
      | 'DELIVERY_BASE_FEE'
      | 'DELIVERY_PER_KM_FEE'
      | 'DELIVERY_MAX_KM'
      | 'OTP_LIMIT_PER_NUMBER'
      | 'OTP_LIMIT_PER_NUMBER_DAILY'
      | 'OTP_LIMIT_PER_IP'
      | 'LOGIN_LIMIT_PER_IP'
      | 'SMTP_HOST'
      | 'SMTP_PORT'
      | 'SMTP_SECURE'
      | 'SMTP_USER'
      | 'SMTP_PASS'
      | 'MAIL_FROM'
      | 'APPLINK_OTP_REQUEST_URL'
      | 'APPLINK_OTP_VERIFY_URL'
      | 'APPLINK_SMS_SEND_URL'
      | 'APPLINK_SUBSCRIPTION_SEND_URL'
      | 'APPLINK_SUBSCRIPTION_QUERY_BASE_URL'
      | 'APPLINK_SUBSCRIPTION_CHARGING_INFO_URL'
      | 'APPLINK_CAAS_DEBIT_URL'
      | 'APPLINK_CAAS_OTP_VERIFY_URL'
      | 'GOOGLE_PLACES_API_KEY'
      | 'GOOGLE_TTS_API_KEY'
      | 'GOOGLE_TTS_VOICE_BN'
    >
  >;

export interface AppDeps {
  stores?: Stores;
  applink?: ApplinkClient | undefined;
  /**
   * Sends the account codes. Defaults to SMTP from SMTP_HOST; without it, the server log in
   * development and nothing (SERVICE_TROUBLE) otherwise. Tests pass a capturing one.
   */
  mailer?: Mailer | undefined;
  callbackSink?: CallbackSink;
  queue?: JobQueue;
  /** Seams to the domain layer (workstream B). Defaults change no state. */
  ports?: DomainPorts;
  /** Workstream B's store, phone hash and push sender. Defaults to in-memory. */
  domain?: DomainOptions;
  /** Plan prices, charge amounts and allowances. Defaults are placeholders from the plan. */
  billing?: BillingConfig;
  /** Where operational alerts go. Defaults to the webhook in ALERT_WEBHOOK_URL, else nowhere. */
  alerts?: Alerter;
  /** The map picker's place search. Defaults to Google from GOOGLE_PLACES_API_KEY, else none. */
  places?: PlacesClient | undefined;
  /** Text read aloud for phones without the voice. Defaults to Google from GOOGLE_TTS_API_KEY, else none. */
  speech?: SpeechClient | undefined;
  now?: () => Date;
  /** Where server logs go. Tests use it to inspect what is logged; defaults to stdout. */
  logStream?: { write(chunk: string): void };
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Platform services other workstreams call, for example `app.services.sms.enqueue(...)`. */
    services: Services;
  }
}

export function buildApp(config: AppConfig, deps: AppDeps = {}): FastifyInstance {
  // The callback key is a secret path segment: keep it out of every log line.
  const callbackKey = config.APPLINK_CALLBACK_PATH_KEY?.trim();

  const app = Fastify({
    logger: {
      level: config.NODE_ENV === 'test' && !deps.logStream ? 'silent' : 'info',
      // Logs hold identifiers only: never tokens, message bodies, OTPs or the callback key.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-step-up-token"]'],
      serializers: {
        req(req) {
          return {
            method: req.method,
            url: redactCallbackKey(req.url, callbackKey),
            host: req.headers?.host,
            remoteAddress: req.ip,
            remotePort: req.socket?.remotePort,
          };
        },
      },
      ...(deps.logStream ? { stream: deps.logStream } : {}),
    },
    trustProxy: true, // behind Caddy
    bodyLimit: 1024 * 1024,
  });

  // Fastify's default 404 line names the full URL, which for a callback route holds the key.
  app.setNotFoundHandler((_req, reply) =>
    reply.code(404).send({ success: false, error: { code: 'NOT_FOUND' } }),
  );

  // Responses carry tokens and personal data: never cache them, never let a browser sniff them.
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    if (req.url.startsWith('/api/v1/')) reply.header('cache-control', 'no-store');
  });

  // One noisy client must not starve the rest. The callbacks and the health probe are exempt: the
  // callbacks come from Applink and must always be acknowledged.
  const perIp = createIpLimiter(300, 60_000);
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/v1/')) return;
    if (!perIp.hit(req.ip)) {
      return reply
        .code(429)
        .header('retry-after', '60')
        .send({ success: false, error: { code: 'RATE_LIMITED', retryAfterSeconds: 60 } });
    }
  });

  // Liveness probe for the deploy smoke test and UptimeRobot.
  app.get('/healthz', async () => ({ status: 'ok' }));

  // Day 1 persistence is in memory. Postgres implementations replace it when B's migrations land.
  const stores = deps.stores ?? createMemoryStores();
  const alerts: Alerter =
    deps.alerts ??
    (config.ALERT_WEBHOOK_URL
      ? createWebhookAlerter({
          url: config.ALERT_WEBHOOK_URL,
          onFailure: (kind) => app.log.warn({ kind }, 'alert could not be delivered'),
        })
      : noopAlerter);
  const applink = 'applink' in deps ? deps.applink : createApplinkFromConfig(config, alerts);

  // Everything the platform does after a callback or for an outbound message runs on a queue.
  // Day 2 uses the in-memory queue; pg-boss replaces it once the Postgres stores land.
  const queue = deps.queue ?? createMemoryQueue();
  const domainHooks = createDomainHooks(); // workstream B (src/domain/register.ts)
  const services = createServices({
    stores,
    applink,
    queue,
    ports: deps.ports ?? domainHooks.ports,
    billing: deps.billing ?? DEFAULT_BILLING,
    alerts,
    log: {
      info: (obj, msg) => app.log.info(obj, msg),
      warn: (obj, msg) => app.log.warn(obj, msg),
      error: (obj, msg) => app.log.error(obj, msg),
    },
    now: deps.now ?? (() => new Date()),
    smsKeyword: config.SMS_KEYWORD ?? 'UPOSHOM',
    smsSourceAddress: config.APPLINK_SMS_SOURCE_ADDRESS,
    smsDeliveryReports: config.SMS_DELIVERY_REPORTS === 'on',
    smsMinIntervalMs: config.SMS_MAX_PER_SECOND
      ? Math.ceil(1000 / config.SMS_MAX_PER_SECOND)
      : undefined,
    support: {
      ...(config.SUPPORT_EMAIL ? { email: config.SUPPORT_EMAIL } : {}),
      ...(config.SUPPORT_PHONE ? { phone: config.SUPPORT_PHONE } : {}),
    },
  });
  app.decorate('services', services);
  // Without a configured secret (development and tests only) tokens last as long as the process.
  const tokens = createTokenService(config.JWT_SECRET ?? randomBytes(32).toString('hex'), deps.now);
  registerAuthGuard(app, tokens);
  const mailer: Mailer | undefined =
    'mailer' in deps
      ? deps.mailer
      : config.SMTP_HOST && config.MAIL_FROM
        ? createSmtpMailer({
            host: config.SMTP_HOST,
            port: config.SMTP_PORT ?? 587,
            secure: config.SMTP_SECURE ?? false,
            user: config.SMTP_USER,
            pass: config.SMTP_PASS,
            from: config.MAIL_FROM,
          })
        : config.NODE_ENV === 'development'
          ? createLogMailer({ warn: (obj, msg) => app.log.warn(obj, msg) })
          : undefined;
  const otp = createOtpService({
    stores,
    applink,
    mailer,
    tokens,
    log: { warn: (obj, msg) => app.log.warn(obj, msg) },
    ...(config.ADMIN_EMAILS ? { adminEmails: new Set(config.ADMIN_EMAILS) } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    rateLimits:
      config.AUTH_RATE_LIMITS === 'off'
        ? false
        : {
            ...(config.OTP_LIMIT_PER_NUMBER ? { otpPerNumber: config.OTP_LIMIT_PER_NUMBER } : {}),
            ...(config.OTP_LIMIT_PER_NUMBER_DAILY
              ? { otpPerNumberDaily: config.OTP_LIMIT_PER_NUMBER_DAILY }
              : {}),
            ...(config.OTP_LIMIT_PER_IP ? { otpPerIp: config.OTP_LIMIT_PER_IP } : {}),
            ...(config.LOGIN_LIMIT_PER_IP ? { loginPerIp: config.LOGIN_LIMIT_PER_IP } : {}),
          },
  });
  domainHooks.attach(app, {
    stores,
    services,
    queue,
    now: deps.now,
    nodeEnv: config.NODE_ENV,
    smsKeyword: config.SMS_KEYWORD ?? 'UPOSHOM',
    options: deps.domain,
    familyLink: { request: otp.requestFamilyLink, verify: otp.verifyFamilyLink },
    phoneLinking: config.FAMILY_PHONE_LINKING === 'on',
    tokens,
    delivery: deliveryRates(config),
  });
  app.addHook('onReady', () => queue.start());
  app.addHook('onClose', () => queue.stop());

  // Applink callbacks live at /api/applink/<key>/..., the key being an unguessable path segment.
  const key = callbackKey;
  void app.register(
    applinkCallbackRoutes({
      dedupe: stores.dedupe,
      sink: deps.callbackSink ?? services.sink,
      applicationId: config.APPLINK_APP_ID,
    }),
    { prefix: key ? `/api/applink/${key}` : '/api/applink' },
  );

  void app.register(authRoutes(otp), { prefix: '/api/v1/auth' });
  void app.register(
    billingRoutes({
      users: stores.users,
      subscriptions: services.subscriptions,
      entitlements: services.entitlements,
      otp: { request: otp.requestSubscription, verify: otp.verifySubscription },
    }),
    { prefix: '/api/v1/billing' },
  );
  void app.register(caasRoutes({ users: stores.users, caas: services.caas }), {
    prefix: '/api/v1/billing/caas',
  });
  // Public pages Applink checks before approval: terms, privacy and the support contact.
  void app.register(
    legalRoutes({
      appName: 'Uposhom',
      supportEmail: config.SUPPORT_EMAIL,
      supportPhone: config.SUPPORT_PHONE,
      smsKeyword: config.SMS_KEYWORD ?? 'UPOSHOM',
      billing: deps.billing ?? DEFAULT_BILLING,
      lastUpdated: '22 November 2026',
    }),
  );
  void app.register(
    optOutRoutes({
      users: stores.users,
      unregister: services.unregister,
      subscriptions: services.subscriptions,
      privacy: services.privacy,
    }),
    { prefix: '/api/v1/account' },
  );
  // Place search for the map picker. Our server calls Google, so the key never ships in the app.
  const places =
    'places' in deps
      ? deps.places
      : config.GOOGLE_PLACES_API_KEY
        ? createGooglePlaces({ apiKey: config.GOOGLE_PLACES_API_KEY })
        : undefined;
  void app.register(
    placesRoutes({
      places,
      rateLimit: stores.rateLimit,
      now: deps.now ?? (() => new Date()),
      log: { warn: (obj, msg) => app.log.warn(obj, msg) },
    }),
    { prefix: '/api/v1/places' },
  );
  // Read-aloud fallback for phones without a Bangla voice. Our server calls Google: no key in the app.
  const speech =
    'speech' in deps
      ? deps.speech
      : config.GOOGLE_TTS_API_KEY
        ? createGoogleSpeech({
            apiKey: config.GOOGLE_TTS_API_KEY,
            voices: { bn: config.GOOGLE_TTS_VOICE_BN },
          })
        : undefined;
  void app.register(
    speechRoutes({
      speech,
      rateLimit: stores.rateLimit,
      now: deps.now ?? (() => new Date()),
      log: { warn: (obj, msg) => app.log.warn(obj, msg) },
    }),
    { prefix: '/api/v1/speech' },
  );

  return app;
}
