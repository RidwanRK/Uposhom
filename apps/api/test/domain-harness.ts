import type { ApplinkClient } from '@uposhom/applink-client';
import { buildApp, type AppConfig } from '../src/app.js';
import { createTokenService } from '../src/auth/tokens.js';
import type { PushSender } from '../src/domain/push.js';
import { createMemoryDomainStore } from '../src/domain/memory.js';
import type { DomainStore } from '../src/domain/types.js';
import { createMemoryQueue } from '../src/queue/memory.js';
import { createMemoryStores } from '../src/stores/memory.js';
import type { AccountType, UserRecord } from '../src/stores/types.js';
import { captureMailer, emailFor } from './mail.js';
import { fakeApplink, SUB } from './platform.js';

const SECRET = 'x'.repeat(40);

/**
 * Workstream B's test app: A's real platform with B's real domain wired in through the ports
 * (A's own harness in platform.ts swaps them for no-ops, which is right for A's tests). Same
 * clock and fakes as A's harness.
 */
export async function domainHarness(
  opts: {
    store?: DomainStore;
    push?: PushSender;
    /** Extra Applink fakes, for example requestOtp and verifyOtp for Family Link. */
    applink?: Record<string, unknown>;
    /** Extra configuration, for example SUPPORT_EMAIL. */
    config?: Partial<AppConfig>;
  } = {},
) {
  const store = opts.store ?? createMemoryDomainStore();
  const queue = createMemoryQueue({ retryDelayScale: 0 });
  const stores = createMemoryStores();
  const applink = fakeApplink(opts.applink);
  const clock = { now: new Date('2026-11-22T10:00:00Z') };
  const mail = captureMailer();
  const app = buildApp(
    { NODE_ENV: 'test', JWT_SECRET: SECRET, SMS_KEYWORD: 'UPOSHOM', ...opts.config },
    {
      stores,
      queue,
      applink: applink as unknown as ApplinkClient,
      mailer: mail,
      now: () => clock.now,
      domain: {
        store,
        ...(opts.push ? { push: opts.push } : {}),
      },
    },
  );
  await app.ready();
  const tokens = createTokenService(SECRET, () => clock.now);
  let drafts = 0;
  const bearer = async (user: UserRecord) => ({
    authorization: `Bearer ${await tokens.signAccess({
      userId: user.id,
      role: user.accountType === 'PHARMACY' ? 'PHARMACY_OWNER' : 'FAMILY_ADMIN',
      isAdmin: user.isAdmin,
    })}`,
  });
  /** Calls a route as a signed-in user. */
  const api = async (
    user: UserRecord,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { ...(await bearer(user)), ...headers },
      ...(payload ? { payload } : {}),
    });
  return {
    app,
    queue,
    stores,
    applink,
    mail,
    clock,
    bearer,
    addUser: (subscriberId = SUB, o: { msisdn?: string; accountType?: AccountType } = {}) =>
      stores.users.upsertVerified({
        msisdn: o.msisdn ?? '8801959979376',
        email: emailFor(o.msisdn ?? '8801959979376'),
        accountType: o.accountType ?? 'INDIVIDUAL',
        subscriberId,
        subscriptionStatus: 'REGISTERED',
      }),
    callback: async (path: string, payload: object) =>
      (await app.inject({ method: 'POST', url: `/api/applink/${path}`, payload })).json(),
    api,
    /**
     * Confirms medicines the only way the app can: a scanned prescription's DRAFT (saved here as
     * upload-and-parse would, without the AI call), then POST /prescriptions/:id/confirm.
     */
    prescribe: async (user: UserRecord, body: { profileId: string; items?: object[] }) => {
      const id = `pre_draft${++drafts}`;
      await store.prescriptions.saveConfirmed({
        prescription: {
          id,
          profileId: body.profileId,
          status: 'DRAFT',
          startDate: null,
          createdBy: user.id,
          confirmedBy: null,
          confirmedAt: null,
          stoppedAt: null,
          createdAt: clock.now,
        },
        items: [],
        doses: [],
      });
      return api(user, 'POST', `/prescriptions/${id}/confirm`, body);
    },
  };
}

export type DomainHarness = Awaited<ReturnType<typeof domainHarness>>;
