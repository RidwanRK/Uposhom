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
    style: 'alarm' as 'alarm' | 'notification',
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
    AndroidCategory: { ALARM: 'alarm', REMINDER: 'reminder' },
    AndroidStyle: { BIGTEXT: 2 },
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
vi.mock('../store/settings', () => ({
  settingsHydrated: () => true,
  useSettings: { getState: () => ({ reminderStyle: fake.state.style }) },
}));

import {
  ALARM_CHANNEL_ID,
  CHANNEL_ID,
  MAX_ALARMS,
  REMINDER_DAYS,
  TEST_DOSE_ID,
  cancelAllReminders,
  cancelDoseAlarm,
  findRingingAlarms,
  handleReminderAction,
  refreshReminders,
  scheduleTestAlarm,
  snoozeDoseAlarm,
  syncReminders,
} from './reminders';

const MIN = 60_000;
/** A minute-aligned moment an hour ahead: doses at `at(0)` are due together. */
const T0 = Math.ceil((Date.now() + 60 * MIN) / MIN) * MIN;
const at = (minutes: number) => new Date(T0 + minutes * MIN).toISOString();

const dose = (over: Partial<Dose> = {}): Dose => ({
  id: 'd1',
  medicine: 'Napa 500',
  dueAt: at(0),
  status: 'SCHEDULED',
  profileId: 'p1',
  ...over,
});

const NAPA = dose();
const SECLO = dose({ id: 'd2', medicine: 'Seclo 20' });

/** The trigger time arrives: the alarm is now on screen and sounding. */
function fire(id: string): Shown {
  const { notification } = fake.triggers.get(id)!;
  fake.triggers.delete(id);
  fake.displayed.set(id, notification);
  return notification;
}

const DAY = 24 * 60;
const items = (n: Shown) => JSON.parse(n.data.doses!) as { id: string }[];

/** p1 is whose doses the plain syncReminders tests send. */
const only = (...ids: string[]) => ({ ringFor: ids, fetched: ids });
const sync = (doses: Dose[], who = only('p1'), names: Record<string, string> = {}) =>
  syncReminders(doses, names, who);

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

/** The medicines (dose ids) with a reminder waiting, however they are grouped. */
const scheduled = () =>
  [...fake.triggers.values()].flatMap((t) => items(t.notification).map((i) => i.id)).sort();
const triggerIds = () => [...fake.triggers.keys()].sort();
const theTrigger = () => {
  expect(fake.triggers.size).toBe(1);
  return [...fake.triggers.values()][0]!;
};

beforeEach(() => {
  fake.triggers.clear();
  fake.displayed.clear();
  fake.state.exactAlarms = true;
  fake.state.style = 'alarm';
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

describe('alarm style', () => {
  it('rings until answered, with two answers and a full-screen intent', async () => {
    await sync([NAPA]);
    const { notification, trigger } = theTrigger();
    expect(notification.data.mode).toBe('alarm');
    expect(notification.android).toMatchObject({
      channelId: ALARM_CHANNEL_ID,
      category: 'alarm',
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
    await sync([NAPA]);
    expect(theTrigger().trigger.alarmManager).toEqual({ type: 1 });
  });

  it('creates both channels', async () => {
    await sync([NAPA]);
    expect(fake.notifee.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: CHANNEL_ID }),
    );
    expect(fake.createAlarmChannel).toHaveBeenCalledWith(
      ALARM_CHANNEL_ID,
      'notif.channelNameAlarm',
    );
  });
});

describe('notification style', () => {
  beforeEach(() => {
    fake.state.style = 'notification';
  });

  it('is a plain notification: no loop, no full screen, still two answers', async () => {
    await sync([NAPA]);
    const { notification } = theTrigger();
    expect(notification.data.mode).toBe('notification');
    expect(notification.android).toMatchObject({ channelId: CHANNEL_ID, category: 'reminder' });
    expect(notification.android).not.toHaveProperty('loopSound');
    expect(notification.android).not.toHaveProperty('fullScreenAction');
    expect(notification.android).not.toHaveProperty('ongoing');
    expect(
      (notification.android.actions as { pressAction: { id: string } }[]).map(
        (a) => a.pressAction.id,
      ),
    ).toEqual(['taken', 'snooze']);
  });

  it('is not an alarm to the alarm screen, and can still be answered', async () => {
    await sync([NAPA]);
    const ringing = fire(theTrigger().notification.id);
    expect(await findRingingAlarms()).toEqual([]);
    await handleReminderAction('taken', ringing.data);
    expect(fake.displayed.size).toBe(0);
    expect(fake.act).toHaveBeenCalledWith('d1', { action: 'TAKEN' }, 'notification');
  });

  it('puts medicines due together in one notification, and answers them all', async () => {
    const later = dose({ id: 'd3', medicine: 'Fexo 120', dueAt: at(10) });
    await sync([NAPA, SECLO, later]);
    expect(fake.triggers.size).toBe(2);
    const together = [...fake.triggers.values()].find((t) => items(t.notification).length === 2)!;
    expect(items(together.notification).map((i) => i.id)).toEqual(['d1', 'd2']);
    expect(together.notification.data.mode).toBe('notification');
    await handleReminderAction('taken', fire(together.notification.id).data);
    expect(fake.act).toHaveBeenCalledTimes(2);
    expect(scheduled()).toEqual(['d3']);
  });

  it('changing the choice sets every waiting reminder again in the new kind', async () => {
    fake.state.style = 'alarm';
    await sync([NAPA]);
    expect(theTrigger().notification.data.mode).toBe('alarm');
    fake.state.style = 'notification';
    await sync([NAPA]);
    expect(theTrigger().notification.data.mode).toBe('notification');
    expect(fake.notifee.createTriggerNotification).toHaveBeenCalledTimes(2);
  });
});

describe('medicines due together', () => {
  it('come in one reminder that lists them all', async () => {
    const lunch = dose({ id: 'd3', medicine: 'Fexo 120', dueAt: at(240) });
    await sync([NAPA, SECLO, lunch]);
    expect(fake.triggers.size).toBe(2);
    const together = [...fake.triggers.values()].find((t) => items(t.notification).length === 2)!;
    expect(items(together.notification).map((i) => i.id)).toEqual(['d1', 'd2']);
    expect(together.notification.body).toContain('Napa 500');
    expect(together.notification.body).toContain('Seclo 20');
    expect(together.notification.android).toHaveProperty('style');
  });

  it('are also one reminder across family members, each with whose it is', async () => {
    await sync([NAPA, dose({ id: 'm1', profileId: 'p2' })], only('p1', 'p2'), {
      p1: 'Rahim',
      p2: 'Amina',
    });
    const { notification } = theTrigger();
    expect(notification.body).toContain('(Rahim)');
    expect(notification.body).toContain('(Amina)');
  });

  it('Taken answers all of them with one tap', async () => {
    await sync([NAPA, SECLO]);
    const ringing = fire(theTrigger().notification.id);
    await handleReminderAction('taken', ringing.data);
    expect(fake.displayed.size).toBe(0);
    expect(fake.triggers.size).toBe(0);
    expect(fake.act).toHaveBeenCalledTimes(2);
    expect(fake.act).toHaveBeenCalledWith('d1', { action: 'TAKEN' }, 'notification');
    expect(fake.act).toHaveBeenCalledWith('d2', { action: 'TAKEN' }, 'notification');
  });

  it('Snooze rings all of them again together, 15 minutes later, and again after that', async () => {
    await sync([NAPA, SECLO]);
    let ringing = fire(theTrigger().notification.id);
    for (let i = 0; i < 2; i++) {
      const before = Date.now();
      await handleReminderAction('snooze', ringing.data);
      expect(fake.displayed.size).toBe(0);
      const { notification, trigger } = theTrigger();
      expect(notification.id.startsWith('snz:')).toBe(true);
      expect(items(notification).map((x) => x.id)).toEqual(['d1', 'd2']);
      const wait = (trigger.timestamp as number) - before;
      expect(wait).toBeGreaterThanOrEqual(15 * MIN);
      expect(wait).toBeLessThan(16 * MIN);
      ringing = fire(notification.id);
    }
    expect(fake.act).toHaveBeenCalledWith(
      'd2',
      { action: 'SNOOZE', snoozeMinutes: 15 },
      'notification',
    );
  });

  it('queues every answer when offline', async () => {
    await sync([NAPA, SECLO]);
    fake.act.mockRejectedValue(new Error('offline'));
    await handleReminderAction('taken', fire(theTrigger().notification.id).data);
    expect(fake.enqueue).toHaveBeenCalledWith('d1', { action: 'TAKEN' });
    expect(fake.enqueue).toHaveBeenCalledWith('d2', { action: 'TAKEN' });
  });

  it('answering one alarm rings the next one that is still on screen', async () => {
    await sync([NAPA, dose({ id: 'd2', medicine: 'Seclo 20', dueAt: at(5) })]);
    const [a, b] = [...fake.triggers.keys()];
    const first = fire(a!);
    fire(b!);
    await handleReminderAction('taken', first.data);
    expect(fake.notifee.displayNotification).toHaveBeenCalledTimes(1);
    expect((await findRingingAlarms()).map((x) => x.items[0]!.id)).toEqual(['d2']);
  });
});

describe('answering inside the app', () => {
  it('taking one medicine leaves the others in the reminder', async () => {
    await sync([NAPA, SECLO]);
    await cancelDoseAlarm('d1');
    expect(scheduled()).toEqual(['d2']);
    await cancelDoseAlarm('d2');
    expect(fake.triggers.size).toBe(0);
  });

  it('one medicine of a ringing alarm: the rest keeps ringing', async () => {
    await sync([NAPA, SECLO]);
    fire(theTrigger().notification.id);
    await cancelDoseAlarm('d1');
    const [left] = await findRingingAlarms();
    expect(left!.items.map((i) => i.id)).toEqual(['d2']);
  });

  it('snoozing one medicine rings it alone in 15 minutes', async () => {
    await sync([NAPA, SECLO]);
    await snoozeDoseAlarm(NAPA);
    expect(triggerIds().filter((id) => id.startsWith('snz:'))).toHaveLength(1);
    const together = [...fake.triggers.values()].find(
      (t) => !t.notification.id.startsWith('snz:'),
    )!;
    expect(items(together.notification).map((i) => i.id)).toEqual(['d2']);
  });
});

describe('test alarm', () => {
  it('rings and snoozes but is never sent to the server', async () => {
    await scheduleTestAlarm();
    await handleReminderAction('snooze', fire(TEST_DOSE_ID).data);
    expect(triggerIds()[0]).toContain(TEST_DOSE_ID);
    expect(fake.act).not.toHaveBeenCalled();
    expect(fake.enqueue).not.toHaveBeenCalled();
  });

  it('is left alone by a refresh', async () => {
    await scheduleTestAlarm();
    await sync([NAPA]);
    expect(triggerIds()).toContain(TEST_DOSE_ID);
  });
});

describe('syncReminders', () => {
  it('does not add a second alarm beside a pending snooze', async () => {
    await sync([NAPA]);
    await handleReminderAction('snooze', fire(theTrigger().notification.id).data);
    await sync([dose({ status: 'SNOOZED', dueAt: at(-45) })]);
    expect(triggerIds()).toHaveLength(1);
    expect(triggerIds()[0]).toMatch(/^snz:/);
  });

  it('stops the snooze and the ringing of a dose the server no longer lists', async () => {
    await sync([NAPA, dose({ id: 'later', dueAt: at(30) })]);
    const [a, b] = [...fake.triggers.keys()].sort();
    await handleReminderAction('snooze', fire(a!).data);
    fire(b!);
    await sync([]);
    expect(fake.triggers.size).toBe(0);
    expect(fake.displayed.size).toBe(0);
  });

  it('silences a dose answered elsewhere, but not the others of its reminder', async () => {
    await sync([NAPA, SECLO]);
    fire(theTrigger().notification.id);
    await sync([dose({ status: 'TAKEN' }), SECLO]);
    const [left] = await findRingingAlarms();
    expect(left!.items.map((i) => i.id)).toEqual(['d2']);
  });

  it('keeps the medicines of a profile it has no doses for, and drops removed ones', async () => {
    const other = dose({ id: 'other', profileId: 'p2' });
    await sync([NAPA, other, dose({ id: 'gone', dueAt: at(30) })], only('p1', 'p2'));
    await sync([NAPA], { ringFor: ['p1', 'p2'], fetched: ['p1'] });
    expect(scheduled()).toEqual(['d1', 'other']);
  });

  it('removes the alarms and snoozes of a profile this phone no longer rings for', async () => {
    await sync(
      [dose({ id: 'old', profileId: 'p2' }), dose({ id: 'old2', profileId: 'p2', dueAt: at(5) })],
      only('p2'),
    );
    await handleReminderAction('snooze', fire(triggerIds()[1]!).data);
    await scheduleTestAlarm();
    await sync([NAPA]);
    expect(scheduled().sort()).toEqual(['d1', TEST_DOSE_ID]);
  });

  it('keeps a due alarm that Android has not delivered yet', async () => {
    await sync([NAPA]);
    // The trigger time passed, Android has not delivered it: the server still lists it as open.
    const [id] = triggerIds();
    fake.triggers.get(id!)!.trigger.timestamp = Date.now() - MIN;
    await sync([dose({ dueAt: at(-61) })]);
    expect(triggerIds()).toEqual([id]);
  });

  it('schedules the server’s whole window, not just two days', async () => {
    await sync([
      dose({ id: 'soon' }),
      dose({ id: 'later', dueAt: new Date(Date.now() + 13 * DAY * MIN).toISOString() }),
      dose({
        id: 'beyond',
        dueAt: new Date(Date.now() + (REMINDER_DAYS * DAY + 5) * MIN).toISOString(),
      }),
    ]);
    expect(scheduled()).toEqual(['later', 'soon']);
  });

  it('keeps the soonest reminders within Android’s alarm limit', async () => {
    const many = Array.from({ length: MAX_ALARMS + 20 }, (_, i) =>
      dose({ id: `m${i}`, dueAt: at(i) }),
    );
    await sync([...many].reverse());
    expect(fake.triggers.size).toBe(MAX_ALARMS);
    expect(scheduled()).toContain('m0');
    expect(scheduled()).not.toContain(`m${MAX_ALARMS}`);
  });

  it('rewrites an alarm only when it changed or was lost', async () => {
    const doses = [dose({ id: 'same' })];
    const writes = () => fake.notifee.createTriggerNotification.mock.calls.length;
    await sync(doses);
    await sync(doses);
    expect(writes()).toBe(1);
    await sync([...doses, dose({ id: 'joins', medicine: 'Seclo' })]);
    expect(writes()).toBe(2);
    expect(scheduled()).toEqual(['joins', 'same']);
    fake.triggers.clear();
    await sync([...doses, dose({ id: 'joins', medicine: 'Seclo' })]);
    expect(scheduled()).toEqual(['joins', 'same']);
  });
});

describe('refreshReminders', () => {
  const doses = {
    p1: [dose({ id: 'mine' })],
    p2: [dose({ id: 'ma', profileId: 'p2', dueAt: at(10 * DAY) })],
    p3: [dose({ id: 'watched', profileId: 'p3' })],
  };

  it('on the admin’s phone, rings for every profile it can answer for', async () => {
    serve(circle({ p1: 'ADMIN', p2: 'ADMIN', p3: 'VIEWER' }), doses);
    await refreshReminders();
    expect(scheduled()).toEqual(['ma', 'mine']);
    expect(fake.today).toHaveBeenCalledWith('p2', REMINDER_DAYS);
    const mine = [...fake.triggers.values()].find((t) => items(t.notification)[0]!.id === 'ma')!;
    expect(JSON.parse(mine.notification.data.doses!)[0].profileName).toBe('name-p2');
  });

  it('on a member’s own phone, rings only for that member', async () => {
    fake.state.session.user = { id: 'mdv_1', role: 'FAMILY_MEMBER' };
    serve(circle({ p2: 'CAREGIVER', p1: 'VIEWER' }, 'p2'), doses);
    await refreshReminders();
    expect(scheduled()).toEqual(['ma']);
  });

  it('keeps one profile’s alarms when only that fetch fails', async () => {
    serve(circle({ p1: 'ADMIN', p2: 'ADMIN' }), doses);
    await refreshReminders();
    serve(circle({ p1: 'ADMIN', p2: 'ADMIN' }), { p1: doses.p1, p2: null });
    await refreshReminders();
    expect(scheduled()).toEqual(['ma', 'mine']);
  });

  it('changes nothing offline', async () => {
    serve(circle({ p1: 'ADMIN' }), doses);
    await refreshReminders();
    fake.circle.mockRejectedValue(Object.assign(new Error('network'), { status: 0 }));
    await refreshReminders();
    expect(scheduled()).toEqual(['mine']);
  });

  it('stops a member’s phone the admin disconnected', async () => {
    fake.state.session.user = { id: 'mdv_1', role: 'FAMILY_MEMBER' };
    serve(circle({ p2: 'CAREGIVER' }, 'p2'), doses);
    await refreshReminders();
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
    await sync([NAPA, dose({ id: 'd9', dueAt: at(30) })]);
    fire(triggerIds()[0]!);
    await cancelAllReminders();
    expect(fake.triggers.size).toBe(0);
    expect(fake.displayed.size).toBe(0);
  });
});
