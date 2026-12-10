import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CircleResponse, Dose, LinkRole } from '@uposhom/shared';

interface Shown {
  id: string;
  data: Record<string, string>;
  android: Record<string, unknown>;
}

const fake = vi.hoisted(() => {
  const triggers = new Map<string, { notification: Shown; trigger: Record<string, unknown> }>();
  const displayed = new Map<string, Shown>();
  const state = {
    exactAlarms: true,
    session: {
      hydrated: true,
      accessToken: 'token' as string | null,
      user: { id: 'u1', role: 'FAMILY_ADMIN' },
    },
    queued: [] as { id: number; doseId: string; body: { action: string } }[],
  };
  const notifee = {
    createChannel: vi.fn(),
    getNotificationSettings: async () => ({ android: { alarm: state.exactAlarms ? 1 : 0 } }),
    createTriggerNotification: vi.fn(async (n: Shown, trigger: Record<string, unknown>) => {
      triggers.set(n.id, { notification: n, trigger });
    }),
    getTriggerNotifications: async () => [...triggers.values()],
    cancelTriggerNotifications: async (ids: string[]) => ids.forEach((id) => triggers.delete(id)),
    cancelNotification: async (id: string) => {
      triggers.delete(id);
      displayed.delete(id);
    },
    displayNotification: vi.fn(async (n: Shown) => void displayed.set(n.id, n)),
    getDisplayedNotifications: async () =>
      [...displayed.values()].map((n) => ({ id: n.id, notification: n })),
  };
  return {
    triggers,
    displayed,
    state,
    notifee,
    act: vi.fn(),
    enqueue: vi.fn(),
    circle: vi.fn(),
    today: vi.fn(),
    createAlarmChannel: vi.fn(),
  };
});

vi.mock('./notifee', () => ({
  getNotifee: () => ({
    default: fake.notifee,
    AndroidImportance: { HIGH: 4 },
    AndroidCategory: { ALARM: 'alarm' },
    AndroidNotificationSetting: { ENABLED: 1 },
    AlarmType: { SET_AND_ALLOW_WHILE_IDLE: 1, SET_ALARM_CLOCK: 4 },
    TriggerType: { TIMESTAMP: 0 },
  }),
}));
vi.mock('./doseAlarm', () => ({
  getDoseAlarm: () => ({ createAlarmChannel: fake.createAlarmChannel }),
}));
vi.mock('../api/endpoints', () => ({
  api: { circles: { get: fake.circle }, doses: { act: fake.act, today: fake.today } },
}));
vi.mock('../db/cache', () => ({
  cache: {
    enqueueAction: fake.enqueue,
    saveCircle: vi.fn(),
    pendingActions: async () => fake.state.queued,
    dropPending: vi.fn(),
  },
}));
vi.mock('../i18n', () => ({ tr: (key: string) => key }));
vi.mock('../store/session', () => ({ useSession: { getState: () => fake.state.session } }));
vi.mock('../store/settings', () => ({ settingsHydrated: () => true, useSettings: {} }));

import {
  ALARM_CHANNEL_ID,
  MAX_ALARMS,
  REMINDER_DAYS,
  TEST_DOSE_ID,
  cancelAllReminders,
  findRingingAlarms,
  handleReminderAction,
  refreshReminders,
  scheduleDoseAlarm,
  syncReminders,
} from './reminders';

const MIN = 60_000;
const inMinutes = (m: number) => new Date(Date.now() + m * MIN).toISOString();

const dose = (over: Partial<Dose> = {}): Dose => ({
  id: 'd1',
  medicine: 'Napa 500',
  dueAt: inMinutes(60),
  status: 'SCHEDULED',
  profileId: 'p1',
  ...over,
});

/** The trigger time arrives: the alarm is now on screen and sounding. */
function fire(id: string): Shown {
  const { notification } = fake.triggers.get(id)!;
  fake.triggers.delete(id);
  fake.displayed.set(id, notification);
  return notification;
}

const DAY = 24 * 60;

/** p1 is whose doses the plain syncReminders tests send. */
const only = (...ids: string[]) => ({ ringFor: ids, fetched: ids });

const circle = (roles: Record<string, LinkRole>, memberProfileId?: string): CircleResponse => ({
  circle: {
    id: 'c1',
    tier: 'PREMIUM',
    memberCount: Object.keys(roles).length,
    ...(memberProfileId ? { memberProfileId } : {}),
  },
  profiles: Object.entries(roles).map(([id, myRole]) => ({
    id,
    name: `name-${id}`,
    relationship: 'SELF',
    mealTimes: { morning: '08:00', noon: '14:00', evening: '18:00', night: '21:00' },
    myRole,
  })),
});

/** What the server returns, per profile; a profile set to null cannot be reached. */
function serve(c: CircleResponse, doses: Record<string, Dose[] | null>) {
  fake.circle.mockResolvedValue(c);
  fake.today.mockImplementation(async (id: string) => {
    const list = doses[id];
    if (list === null) throw new Error('offline');
    return { date: '', timezone: 'Asia/Dhaka', doses: list ?? [] };
  });
}

const scheduled = () => [...fake.triggers.keys()].sort();

beforeEach(() => {
  fake.triggers.clear();
  fake.displayed.clear();
  fake.state.exactAlarms = true;
  fake.state.session.accessToken = 'token';
  fake.state.session.user = { id: 'u1', role: 'FAMILY_ADMIN' };
  fake.state.queued = [];
  fake.circle.mockReset();
  fake.today.mockReset();
  fake.notifee.createTriggerNotification.mockClear();
  fake.act.mockReset().mockResolvedValue({});
  fake.enqueue.mockReset();
  fake.notifee.displayNotification.mockClear();
});

describe('dose alarm', () => {
  it('rings until answered, with two answers and a full-screen intent', async () => {
    await scheduleDoseAlarm(dose());
    const { notification, trigger } = fake.triggers.get('d1')!;
    expect(notification.android).toMatchObject({
      channelId: ALARM_CHANNEL_ID,
      loopSound: true,
      ongoing: true,
      autoCancel: false,
      fullScreenAction: { mainComponent: 'dose-alarm' },
    });
    expect(
      (notification.android.actions as { pressAction: { id: string } }[]).map(
        (a) => a.pressAction.id,
      ),
    ).toEqual(['taken', 'snooze']);
    expect(trigger.alarmManager).toEqual({ type: 4 });
  });

  it('is still scheduled, inexactly, without the exact-alarm permission', async () => {
    fake.state.exactAlarms = false;
    await scheduleDoseAlarm(dose());
    expect(fake.triggers.get('d1')!.trigger.alarmManager).toEqual({ type: 1 });
  });

  it('Taken stops the sound and records the dose', async () => {
    await scheduleDoseAlarm(dose());
    await handleReminderAction('taken', fire('d1').data);
    expect(fake.displayed.size).toBe(0);
    expect(fake.triggers.size).toBe(0);
    expect(fake.act).toHaveBeenCalledWith('d1', { action: 'TAKEN' }, 'notification');
  });

  it('Snooze rings again 15 minutes later, and again after that', async () => {
    await scheduleDoseAlarm(dose());
    let ringing = fire('d1');
    for (let i = 0; i < 2; i++) {
      const before = Date.now();
      await handleReminderAction('snooze', ringing.data);
      expect(fake.displayed.size).toBe(0);
      const at = fake.triggers.get('d1:snooze')!.trigger.timestamp as number;
      expect(at - before).toBeGreaterThanOrEqual(15 * MIN);
      expect(at - before).toBeLessThan(16 * MIN);
      ringing = fire('d1:snooze');
      expect(ringing.data.doseId).toBe('d1');
    }
    expect(fake.act).toHaveBeenLastCalledWith(
      'd1',
      { action: 'SNOOZE', snoozeMinutes: 15 },
      'notification',
    );
  });

  it('queues the answer when offline', async () => {
    await scheduleDoseAlarm(dose());
    fake.act.mockRejectedValue(new Error('offline'));
    await handleReminderAction('taken', fire('d1').data);
    expect(fake.enqueue).toHaveBeenCalledWith('d1', { action: 'TAKEN' });
    expect(fake.displayed.size).toBe(0);
  });

  it('rings the next medicine due at the same time', async () => {
    await scheduleDoseAlarm(dose());
    await scheduleDoseAlarm(dose({ id: 'd2', medicine: 'Seclo 20' }));
    const first = fire('d1');
    fire('d2');
    await handleReminderAction('taken', first.data);
    expect(fake.notifee.displayNotification).toHaveBeenCalledTimes(1);
    expect((await findRingingAlarms()).map((a) => a.dose.id)).toEqual(['d2']);
  });

  it('never sends the test alarm to the server', async () => {
    await scheduleDoseAlarm(dose({ id: TEST_DOSE_ID }));
    await handleReminderAction('snooze', fire(TEST_DOSE_ID).data);
    expect(fake.triggers.has(`${TEST_DOSE_ID}:snooze`)).toBe(true);
    expect(fake.act).not.toHaveBeenCalled();
    expect(fake.enqueue).not.toHaveBeenCalled();
  });
});

describe('syncReminders', () => {
  it('does not add a second alarm beside a pending snooze', async () => {
    await scheduleDoseAlarm(dose());
    await handleReminderAction('snooze', fire('d1').data);
    await syncReminders([dose({ status: 'SNOOZED', dueAt: inMinutes(15) })], {}, only('p1'));
    expect([...fake.triggers.keys()]).toEqual(['d1:snooze']);
  });

  it('stops the snooze and the ringing of a dose the server no longer lists', async () => {
    // Due now, so it counts as one of today's doses.
    const dueAt = inMinutes(0);
    await scheduleDoseAlarm(dose({ id: 'snoozed' }));
    await handleReminderAction('snooze', { ...fire('snoozed').data, dueAt });
    await scheduleDoseAlarm(dose({ id: 'ringing' }));
    fire('ringing').data.dueAt = dueAt;
    await syncReminders([], {}, only('p1'));
    expect(fake.triggers.size).toBe(0);
    expect(fake.displayed.size).toBe(0);
  });

  it('silences a dose answered elsewhere', async () => {
    await scheduleDoseAlarm(dose());
    fire('d1');
    await syncReminders([dose({ status: 'TAKEN' })], {}, only('p1'));
    expect(fake.displayed.size).toBe(0);
  });

  it('leaves the alarms of a profile it has no doses for, and drops removed ones', async () => {
    await scheduleDoseAlarm(dose({ id: 'other', profileId: 'p2' }));
    await scheduleDoseAlarm(dose({ id: 'gone' }));
    await syncReminders([dose()], {}, { ringFor: ['p1', 'p2'], fetched: ['p1'] });
    expect(scheduled()).toEqual(['d1', 'other']);
  });

  it('removes the alarms and snoozes of a profile this phone no longer rings for', async () => {
    await scheduleDoseAlarm(dose({ id: 'old', profileId: 'p2' }));
    await scheduleDoseAlarm(dose({ id: 'old2', profileId: 'p2' }));
    await handleReminderAction('snooze', fire('old2').data);
    await scheduleDoseAlarm(dose({ id: TEST_DOSE_ID, profileId: undefined }));
    await syncReminders([dose()], {}, only('p1'));
    expect(scheduled()).toEqual(['d1', TEST_DOSE_ID]);
  });

  it('keeps a due alarm that Android has not delivered yet', async () => {
    await scheduleDoseAlarm(dose({ dueAt: inMinutes(1) }));
    await syncReminders([dose({ dueAt: inMinutes(-1) })], {}, only('p1'));
    expect(scheduled()).toEqual(['d1']);
  });

  it('schedules the server’s whole window, not just two days', async () => {
    await syncReminders(
      [
        dose({ id: 'soon' }),
        dose({ id: 'later', dueAt: inMinutes(13 * DAY) }),
        dose({ id: 'beyond', dueAt: inMinutes(REMINDER_DAYS * DAY + 5) }),
      ],
      {},
      only('p1'),
    );
    expect(scheduled()).toEqual(['later', 'soon']);
  });

  it('keeps the soonest doses within Android’s alarm limit', async () => {
    const many = Array.from({ length: MAX_ALARMS + 20 }, (_, i) =>
      dose({ id: `m${i}`, dueAt: inMinutes(60 + i) }),
    );
    await syncReminders([...many].reverse(), {}, only('p1'));
    expect(fake.triggers.size).toBe(MAX_ALARMS);
    expect(fake.triggers.has('m0')).toBe(true);
    expect(fake.triggers.has(`m${MAX_ALARMS}`)).toBe(false);
  });

  it('rewrites an alarm only when it changed or was lost', async () => {
    const doses = [dose({ id: 'same' })];
    const writes = () => fake.notifee.createTriggerNotification.mock.calls.length;
    await syncReminders(doses, {}, only('p1'));
    await syncReminders(doses, {}, only('p1'));
    expect(writes()).toBe(1);
    await syncReminders([{ ...doses[0]!, dueAt: inMinutes(90) }], {}, only('p1'));
    expect(writes()).toBe(2);
    fake.triggers.clear();
    await syncReminders([{ ...doses[0]!, dueAt: inMinutes(90) }], {}, only('p1'));
    expect(scheduled()).toEqual(['same']);
  });
});

describe('refreshReminders', () => {
  const doses = {
    p1: [dose({ id: 'mine' })],
    p2: [dose({ id: 'ma', profileId: 'p2', dueAt: inMinutes(10 * DAY) })],
    p3: [dose({ id: 'watched', profileId: 'p3' })],
  };

  it('on the admin’s phone, rings for every profile it can answer for', async () => {
    serve(circle({ p1: 'ADMIN', p2: 'ADMIN', p3: 'VIEWER' }), doses);
    await refreshReminders();
    expect(scheduled()).toEqual(['ma', 'mine']);
    expect(fake.today).toHaveBeenCalledWith('p2', REMINDER_DAYS);
    expect(fake.triggers.get('ma')!.notification.data.profileName).toBe('name-p2');
  });

  it('on a member’s own phone, rings only for that member', async () => {
    fake.state.session.user = { id: 'mdv_1', role: 'FAMILY_MEMBER' };
    serve(circle({ p2: 'CAREGIVER', p1: 'VIEWER' }, 'p2'), doses);
    await refreshReminders();
    expect(scheduled()).toEqual(['ma']);
  });

  it('keeps one profile’s alarms when only that fetch fails', async () => {
    await scheduleDoseAlarm(doses.p2[0]!);
    serve(circle({ p1: 'ADMIN', p2: 'ADMIN' }), { p1: doses.p1, p2: null });
    await refreshReminders();
    expect(scheduled()).toEqual(['ma', 'mine']);
  });

  it('changes nothing offline', async () => {
    await scheduleDoseAlarm(doses.p1[0]!);
    fake.circle.mockRejectedValue(Object.assign(new Error('network'), { status: 0 }));
    await refreshReminders();
    expect(scheduled()).toEqual(['mine']);
  });

  it('stops a member’s phone the admin disconnected', async () => {
    fake.state.session.user = { id: 'mdv_1', role: 'FAMILY_MEMBER' };
    await scheduleDoseAlarm(doses.p2[0]!);
    fake.circle.mockRejectedValue(Object.assign(new Error('gone'), { status: 404 }));
    await refreshReminders();
    expect(scheduled()).toEqual([]);
  });

  it('does not ring again for a dose answered offline', async () => {
    fake.state.queued = [{ id: 1, doseId: 'mine', body: { action: 'TAKEN' } }];
    fake.act.mockRejectedValue(new Error('offline'));
    serve(circle({ p1: 'ADMIN' }), doses);
    await refreshReminders();
    expect(scheduled()).toEqual([]);
  });

  it('runs once more when asked while running', async () => {
    serve(circle({ p1: 'ADMIN' }), doses);
    await Promise.all([refreshReminders(), refreshReminders(), refreshReminders()]);
    expect(fake.circle).toHaveBeenCalledTimes(2);
  });

  it('schedules nothing if the person signs out while it loads', async () => {
    serve(circle({ p1: 'ADMIN' }), doses);
    fake.today.mockImplementation(async () => {
      fake.state.session.user = { id: 'u2', role: 'FAMILY_ADMIN' };
      return { date: '', timezone: 'Asia/Dhaka', doses: doses.p1 };
    });
    await refreshReminders();
    expect(scheduled()).toEqual([]);
  });

  it('signing out removes every alarm, ringing or waiting', async () => {
    await scheduleDoseAlarm(doses.p1[0]!);
    await scheduleDoseAlarm(doses.p2[0]!);
    fire('mine');
    await cancelAllReminders();
    expect(fake.triggers.size).toBe(0);
    expect(fake.displayed.size).toBe(0);
  });
});
