import type { AndroidStyle } from '@notifee/react-native';
import type { CircleResponse, Dose, Profile } from '@uposhom/shared';
import { api } from '../api/endpoints';
import { cache } from '../db/cache';
import { tr } from '../i18n';
import { useSession } from '../store/session';
import { settingsHydrated, useSettings, type ReminderStyle } from '../store/settings';
import { dhakaDateKey, formatTimeBn } from '../utils/dates';
import { getDoseAlarm } from './doseAlarm';
import { getNotifee, type NotifeeModule } from './notifee';
import { medicineNames } from '../utils/drug';

/** Channel id fixed by Master Plan section 17 D: the plain notification (a short default sound). */
export const CHANNEL_ID = 'medication_reminders';
/**
 * The ringing channel (alarm sound on the alarm volume). A new id because Android never lets the
 * sound of an existing channel change.
 */
export const ALARM_CHANNEL_ID = 'medication_reminders_alarm';
/** Marks a dose reminder's data, and the full-screen intent of an alarm (read by DoseAlarmPackage). */
export const ALARM_MARKER = 'dose-alarm';
export const SNOOZE_MINUTES = 15;
/** Medicines due in the same minute share one reminder, with this id plus the minute. */
const GROUP_PREFIX = 'g:';
const SNOOZE_PREFIX = 'snz:';
/** The battery setup screen's sample alarm: rings and snoozes, but is never sent to the server. */
export const TEST_DOSE_ID = 'test:alarm';
/** The most days GET /doses/today returns (the API's DOSE_RULES.maxTodayDays). */
export const REMINDER_DAYS = 14;
const HORIZON_MS = REMINDER_DAYS * 24 * 60 * 60 * 1000;
/** Android allows an app 500 pending alarms: leave room for snoozes. The soonest reminders win. */
export const MAX_ALARMS = 400;

export type ReminderAction = 'taken' | 'snooze' | 'skip';

type AlarmDose = Pick<Dose, 'id' | 'medicine' | 'medicineBn' | 'dueAt' | 'profileId'>;

/** One medicine of a reminder. */
export interface AlarmItem {
  id: string;
  medicine: string;
  medicineBn?: string;
  profileId?: string;
  profileName?: string;
}

/** A reminder on screen: every medicine due at that time, in one. */
export interface RingingAlarm {
  notificationId: string;
  dueAt: string;
  items: AlarmItem[];
  mode: ReminderStyle;
  /** What the notification carried: handleReminderAction takes it as it is. */
  data: Record<string, unknown>;
}

interface PendingAlarm {
  id: string;
  /** When it is due to go off (epoch ms). */
  at: number;
  alarm: RingingAlarm;
}

const isSnoozeId = (id: string) => id.startsWith(SNOOZE_PREFIX);
const groupIdAt = (ms: number) => `${GROUP_PREFIX}${Math.floor(ms / 60_000)}`;

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v !== '' ? v : undefined;

const itemOf = (d: AlarmDose, profileName?: string): AlarmItem => ({
  id: d.id,
  medicine: d.medicine,
  ...(d.medicineBn ? { medicineBn: d.medicineBn } : {}),
  ...(d.profileId ? { profileId: d.profileId } : {}),
  ...(profileName ? { profileName } : {}),
});

/** What the person chose in Settings; anything else is the alarm they have always had. */
const currentStyle = (): ReminderStyle =>
  useSettings.getState().reminderStyle === 'notification' ? 'notification' : 'alarm';

const alarmListeners = new Set<() => void>();

/** Called when an alarm starts or is answered, from anywhere (button, screen, notification). */
export function onAlarmsChanged(listener: () => void): () => void {
  alarmListeners.add(listener);
  return () => void alarmListeners.delete(listener);
}

export function notifyAlarmsChanged(): void {
  alarmListeners.forEach((l) => l());
}

export async function ensureChannel(): Promise<void> {
  const n = getNotifee();
  if (!n) return;
  await n.default.createChannel({
    id: CHANNEL_ID,
    name: tr('notif.channelName'),
    importance: n.AndroidImportance.HIGH,
    vibration: true,
    sound: 'default',
    bypassDnd: false,
  });
  getDoseAlarm()?.createAlarmChannel(ALARM_CHANNEL_ID, tr('notif.channelNameAlarm'));
}

const labelOf = (i: AlarmItem) =>
  `${medicineNames(i.medicine, i.medicineBn).primary}${i.profileName ? ` (${i.profileName})` : ''}`;

/**
 * One reminder for a time, listing every medicine due then. An alarm loops its sound until the
 * notification is cancelled, cannot be swiped away, and on a locked or idle phone opens the alarm
 * screen; a notification is the plain kind: a short sound, nothing more.
 */
function buildNotification(
  n: NotifeeModule,
  id: string,
  dueAt: string,
  items: AlarmItem[],
  style: ReminderStyle,
) {
  const lines = items.map(labelOf);
  const alarm = style === 'alarm';
  return {
    id,
    title: tr('notif.title'),
    body: `${formatTimeBn(dueAt)} · ${lines.join(', ')}`,
    // Everything a snooze or the alarm screen needs, since either may run with the app closed.
    data: {
      kind: ALARM_MARKER,
      mode: style,
      alarmId: id,
      dueAt,
      doses: JSON.stringify(items),
    },
    android: {
      channelId: alarm && getDoseAlarm() ? ALARM_CHANNEL_ID : CHANNEL_ID,
      importance: n.AndroidImportance.HIGH,
      category: alarm ? n.AndroidCategory.ALARM : n.AndroidCategory.REMINDER,
      smallIcon: 'ic_launcher',
      ...(items.length > 1
        ? {
            style: { type: n.AndroidStyle.BIGTEXT as AndroidStyle.BIGTEXT, text: lines.join('\n') },
          }
        : {}),
      pressAction: { id: 'default', launchActivity: 'default' },
      actions: [
        { title: tr('notif.taken'), pressAction: { id: 'taken' } },
        { title: tr('notif.snooze'), pressAction: { id: 'snooze' } },
      ],
      ...(alarm
        ? {
            loopSound: true,
            ongoing: true,
            autoCancel: false,
            lightUpScreen: true,
            fullScreenAction: {
              id: 'default',
              launchActivity: 'default',
              mainComponent: ALARM_MARKER,
            },
          }
        : {}),
    },
  };
}

/**
 * What this process has handed to Android: notification id to everything about the alarm. Empty
 * after a restart, so every alarm is set again then (a force-stop drops them without telling us).
 */
const armed = new Map<string, string>();

const canScheduleExact = async (n: NotifeeModule) =>
  (await n.default.getNotificationSettings()).android.alarm ===
  n.AndroidNotificationSetting.ENABLED;

async function arm(
  n: NotifeeModule,
  notification: ReturnType<typeof buildNotification>,
  timestamp: number,
  exact: boolean,
): Promise<void> {
  await n.default.createTriggerNotification(notification, {
    type: n.TriggerType.TIMESTAMP,
    timestamp,
    // An alarm-clock alarm fires on time even in Doze. Without the exact-alarm permission Notifee
    // schedules no exact alarm at all, so ask for an inexact one: late is better than never.
    alarmManager: {
      type: exact ? n.AlarmType.SET_ALARM_CLOCK : n.AlarmType.SET_AND_ALLOW_WHILE_IDLE,
    },
  });
  armed.set(notification.id, JSON.stringify([timestamp, exact, notification]));
}

/** Set one reminder for these medicines at `atMs`. Idempotent: the same id replaces the earlier one. */
async function scheduleItems(
  items: AlarmItem[],
  dueAt: string,
  atMs: number,
  id: string,
  style: ReminderStyle = currentStyle(),
): Promise<void> {
  const n = getNotifee();
  if (!n || atMs <= Date.now()) return;
  await arm(n, buildNotification(n, id, dueAt, items, style), atMs, await canScheduleExact(n));
}

/** Rings these medicines again in 15 minutes, as one reminder. */
async function snoozeItems(items: AlarmItem[], dueAt: string): Promise<void> {
  const first = items[0];
  if (!first) return;
  await scheduleItems(
    items,
    dueAt,
    Date.now() + SNOOZE_MINUTES * 60 * 1000,
    `${SNOOZE_PREFIX}${Date.now()}:${first.id}`,
  );
}

/**
 * Whose doses ring on this phone. A family member's own phone rings for its own profile only (any
 * other it sees there is read only); any other phone for every profile its account can answer for.
 */
export function alarmProfiles({ circle, profiles }: CircleResponse): Profile[] {
  return circle.memberProfileId
    ? profiles.filter((p) => p.id === circle.memberProfileId)
    : profiles.filter((p) => p.myRole !== 'VIEWER');
}

function alarmFrom(
  notificationId: string,
  data: Record<string, unknown> | undefined,
): RingingAlarm | null {
  if (!data || data.kind !== ALARM_MARKER) return null;
  let items: AlarmItem[] = [];
  const raw = text(data.doses);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        items = parsed.filter(
          (i): i is AlarmItem => !!i && typeof i === 'object' && typeof i.id === 'string' && !!i.id,
        );
      }
    } catch {
      // unreadable: treated as no alarm
    }
  } else if (text(data.doseId)) {
    // An alarm set by an earlier version of the app: one medicine.
    items = [
      itemOf(
        {
          id: text(data.doseId)!,
          medicine: text(data.medicine) ?? '',
          dueAt: '',
          ...(text(data.medicineBn) ? { medicineBn: text(data.medicineBn)! } : {}),
          ...(text(data.profileId) ? { profileId: text(data.profileId)! } : {}),
        },
        text(data.profileName),
      ),
    ];
  }
  if (!items.length) return null;
  return {
    notificationId: notificationId || text(data.alarmId) || '',
    dueAt: text(data.dueAt) ?? new Date().toISOString(),
    items,
    mode: data.mode === 'notification' ? 'notification' : 'alarm',
    data,
  };
}

/** Every dose reminder on screen now, alarm or notification. */
async function findShown(): Promise<RingingAlarm[]> {
  const n = getNotifee();
  if (!n) return [];
  const out: RingingAlarm[] = [];
  for (const shown of await n.default.getDisplayedNotifications()) {
    const alarm = alarmFrom(
      shown.id ?? shown.notification.id ?? '',
      shown.notification.data as Record<string, unknown> | undefined,
    );
    if (alarm) out.push(alarm);
  }
  return out;
}

/** The alarms sounding now (the ones that open the alarm screen), soonest first. */
export async function findRingingAlarms(): Promise<RingingAlarm[]> {
  return (await findShown())
    .filter((a) => a.mode === 'alarm')
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

/** The reminders waiting to go off. */
async function findPending(n: NotifeeModule): Promise<PendingAlarm[]> {
  const out: PendingAlarm[] = [];
  for (const t of await n.default.getTriggerNotifications()) {
    const alarm = alarmFrom(
      t.notification.id ?? '',
      t.notification.data as Record<string, unknown> | undefined,
    );
    if (!alarm) continue;
    const at = (t.trigger as { timestamp?: number }).timestamp ?? 0;
    out.push({ id: t.notification.id ?? '', at, alarm });
  }
  return out;
}

/**
 * Take these doses out of every reminder, ringing or waiting. A reminder left with no medicine is
 * cancelled (its sound stops); one left with some is rebuilt without them.
 */
export async function dropDoses(doseIds: string[]): Promise<void> {
  const n = getNotifee();
  if (!n || !doseIds.length) return;
  const gone = new Set(doseIds);
  const cancelled = new Set<string>();
  for (const a of await findShown()) {
    if (!a.items.some((i) => gone.has(i.id))) continue;
    const left = a.items.filter((i) => !gone.has(i.id));
    if (left.length) {
      await n.default.displayNotification(
        buildNotification(n, a.notificationId, a.dueAt, left, a.mode),
      );
    } else {
      await n.default.cancelNotification(a.notificationId);
      cancelled.add(a.notificationId);
    }
  }
  const exact = await canScheduleExact(n);
  for (const p of await findPending(n)) {
    if (!p.alarm.items.some((i) => gone.has(i.id))) continue;
    const left = p.alarm.items.filter((i) => !gone.has(i.id));
    if (left.length) {
      await arm(n, buildNotification(n, p.id, p.alarm.dueAt, left, p.alarm.mode), p.at, exact);
    } else {
      await n.default.cancelNotification(p.id);
      armed.delete(p.id);
    }
  }
  // A failure here must not stop the caller from setting a snooze.
  await ringNextAlarm(cancelled).catch(() => undefined);
  notifyAlarmsChanged();
}

/**
 * Android plays one notification sound at a time: when an alarm is answered while another one is
 * still on screen, that one is posted again so that it is heard.
 */
async function ringNextAlarm(answered: Set<string>): Promise<void> {
  const n = getNotifee();
  if (!n || !answered.size) return;
  const next = (await findRingingAlarms()).find((a) => !answered.has(a.notificationId));
  if (!next) return;
  await n.default.displayNotification(
    buildNotification(n, next.notificationId, next.dueAt, next.items, next.mode),
  );
}

/** Stop this dose's reminder: it leaves the one ringing now and any still waiting. */
export async function cancelDoseAlarm(doseId: string): Promise<void> {
  await dropDoses([doseId]);
}

/** Stop this dose ringing and ring it again in 15 minutes (the in-app Snooze button). */
export async function snoozeDoseAlarm(dose: AlarmDose, profileName?: string): Promise<void> {
  await dropDoses([dose.id]);
  await snoozeItems([itemOf(dose, profileName)], dose.dueAt);
}

/**
 * Bring the on-device reminders in line with the server's dose events. The app only schedules what
 * the server returned; it never computes a dose time itself. Doses due in the same minute become one
 * reminder. Notifee re-registers triggers after a reboot.
 *
 * `ringFor` is every profile this phone rings for; reminders of any other are removed. `fetched` are
 * those of them whose doses are all in `doses`: the medicines of the rest are left as they are.
 */
export async function syncReminders(
  doses: Dose[],
  profileNames: Record<string, string>,
  { ringFor, fetched }: { ringFor: string[]; fetched: string[] },
): Promise<void> {
  const n = getNotifee();
  if (!n) return;
  await ensureChannel();
  const now = Date.now();
  const ring = new Set(ringFor);
  const known = new Set(fetched);
  const listed = new Set(doses.map((d) => d.id));
  const today = dhakaDateKey(now);

  // Answered somewhere else (an SMS reply, another phone), or gone from the server's list (its
  // prescription was switched off, only for the days the list covers): out of every reminder.
  const answered = new Set(
    doses
      .filter((d) => d.status === 'TAKEN' || d.status === 'TAKEN_LATE' || d.status === 'SKIPPED')
      .map((d) => d.id),
  );
  const waiting = [
    ...(await findShown()),
    ...(await findPending(n)).filter((p) => isSnoozeId(p.id)).map((p) => p.alarm),
  ];
  const drop = new Set<string>();
  for (const a of waiting) {
    for (const i of a.items) {
      const missing =
        !!i.profileId &&
        known.has(i.profileId) &&
        !listed.has(i.id) &&
        dhakaDateKey(a.dueAt) >= today;
      if (answered.has(i.id) || missing) drop.add(i.id);
    }
  }
  if (drop.size) await dropDoses([...drop]);

  const pending = await findPending(n);
  const snoozed = new Set(
    pending.filter((p) => isSnoozeId(p.id)).flatMap((p) => p.alarm.items.map((i) => i.id)),
  );

  // Everything that should be waiting: the server's coming doses, and the medicines of a profile
  // that could not be fetched, as they already are.
  interface Entry {
    item: AlarmItem;
    at: number;
    dueAt: string;
  }
  const entries: Entry[] = doses
    .filter((d) => d.status === 'SCHEDULED' || d.status === 'SNOOZED')
    .map((d) => ({
      item: itemOf(d, d.profileId ? profileNames[d.profileId] : undefined),
      at: new Date(d.dueAt).getTime(),
      dueAt: d.dueAt,
    }))
    // A pending snooze is this dose's next ring: a second reminder would only double it.
    .filter((e) => !snoozed.has(e.item.id) && e.at > now && e.at < now + HORIZON_MS);
  for (const p of pending) {
    if (isSnoozeId(p.id) || p.id.includes(TEST_DOSE_ID) || p.at <= now) continue;
    for (const item of p.alarm.items) {
      if (item.profileId && ring.has(item.profileId) && !known.has(item.profileId)) {
        entries.push({ item, at: p.at, dueAt: p.alarm.dueAt });
      }
    }
  }

  const groups = new Map<string, { at: number; dueAt: string; items: AlarmItem[] }>();
  for (const e of entries.sort((a, b) => a.at - b.at || a.item.id.localeCompare(b.item.id))) {
    const id = groupIdAt(e.at);
    const g = groups.get(id);
    if (g) g.items.push(e.item);
    else groups.set(id, { at: e.at, dueAt: e.dueAt, items: [e.item] });
  }
  const upcoming = [...groups].slice(0, MAX_ALARMS);
  const wanted = new Set(upcoming.map(([id]) => id));

  const stale = pending
    .filter((p) => {
      if (p.id.includes(TEST_DOSE_ID)) return false;
      // A profile this phone no longer rings for: its snoozes go too.
      if (isSnoozeId(p.id)) {
        return p.alarm.items.every((i) => !!i.profileId && !ring.has(i.profileId));
      }
      // Due but not delivered yet (an inexact alarm runs late): it must stay.
      return p.at > now && !wanted.has(p.id);
    })
    .map((p) => p.id);
  if (stale.length) await n.default.cancelTriggerNotifications(stale);

  const exact = await canScheduleExact(n);
  const style = currentStyle();
  const pendingIds = new Set(pending.map((p) => p.id));
  for (const [id, g] of upcoming) {
    const notification = buildNotification(n, id, g.dueAt, g.items, style);
    // Already set and unchanged: a fortnight of alarms is not rewritten on every refresh.
    const same = armed.get(id) === JSON.stringify([g.at, exact, notification]);
    if (!same || !pendingIds.has(id)) await arm(n, notification, g.at, exact);
  }
}

let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let syncing: Promise<void> | null = null;

/**
 * Fetch the coming days' doses of every profile this phone rings for and schedule their alarms.
 * Safe to call often: calls made while one is running share one more run after it. Never throws.
 */
export function refreshReminders(): Promise<void> {
  if (refreshing) {
    refreshAgain = true;
    return refreshing;
  }
  refreshing = (async () => {
    do {
      refreshAgain = false;
      await refreshOnce().catch(() => undefined);
    } while (refreshAgain);
    refreshing = null;
  })();
  return refreshing;
}

async function refreshOnce(): Promise<void> {
  if (!getNotifee()) return;
  await ensureAppStateLoaded();
  const { accessToken, user } = useSession.getState();
  if (!accessToken) return;
  if (user?.role === 'PHARMACY_OWNER') return removeAllAlarms();
  await flushPendingActions();

  let circle: CircleResponse;
  try {
    circle = await api.circles.get();
  } catch (e) {
    // The admin disconnected this member's phone: it stops ringing. Offline, nothing changes.
    const status = (e as { status?: number }).status;
    if (user?.role === 'FAMILY_MEMBER' && (status === 401 || status === 404)) {
      await removeAllAlarms();
    }
    return;
  }
  const ringFor = alarmProfiles(circle).map((p) => p.id);
  const results = await Promise.allSettled(ringFor.map((id) => api.doses.today(id, REMINDER_DAYS)));
  // Answered on this phone but not sent yet: the server still calls these doses open.
  const queued = new Map((await cache.pendingActions()).map((a) => [a.doseId, a.body.action]));
  const doses: Dose[] = [];
  const fetched: string[] = [];
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const profileId = ringFor[i]!;
    fetched.push(profileId);
    for (const d of r.value.doses) {
      const action = queued.get(d.id);
      const status = action === 'TAKEN' ? 'TAKEN' : action === 'SKIP' ? 'SKIPPED' : d.status;
      doses.push({ ...d, profileId, status });
    }
  });

  // Signed out, or someone else signed in, while this was loading.
  if (useSession.getState().user?.id !== user?.id) return;
  void cache.saveCircle(circle);
  const names = Object.fromEntries(circle.profiles.map((p) => [p.id, p.name]));
  syncing = syncReminders(doses, names, { ringFor, fetched });
  await syncing;
}

async function removeAllAlarms(): Promise<void> {
  const n = getNotifee();
  if (!n) return;
  const ids = (await n.default.getTriggerNotifications()).map((t) => t.notification.id ?? '');
  if (ids.length) await n.default.cancelTriggerNotifications(ids);
  for (const a of await findShown()) await n.default.cancelNotification(a.notificationId);
  notifyAlarmsChanged();
}

/** Signing out: nothing keeps ringing for an account this phone has left. Call after it. */
export async function cancelAllReminders(): Promise<void> {
  // A refresh still writing alarms would put some back.
  await syncing?.catch(() => undefined);
  await removeAllAlarms();
}

/** With the app closed nothing has loaded the session or the chosen language yet. */
async function ensureAppStateLoaded() {
  const s = useSession.getState();
  if (!s.hydrated) await s.hydrate();
  if (!settingsHydrated()) await useSettings.persist.rehydrate();
}

/**
 * Taken / Snooze 15m pressed on a reminder, on the alarm screen or its notification, in the
 * foreground or with the app closed. It answers every medicine in that reminder, through the same
 * dose action API as the in-app buttons; offline, the answers are queued in SQLite and sent on the
 * next open. 'skip' stays for older notifications.
 */
export async function handleReminderAction(
  action: ReminderAction,
  data: Record<string, unknown> | undefined,
): Promise<void> {
  const alarm = alarmFrom(text(data?.alarmId) ?? '', data);
  if (!alarm) return;
  await ensureAppStateLoaded();
  const body =
    action === 'taken'
      ? ({ action: 'TAKEN' } as const)
      : action === 'snooze'
        ? ({ action: 'SNOOZE', snoozeMinutes: SNOOZE_MINUTES } as const)
        : ({ action: 'SKIP' } as const);

  // The phone first, so the sound stops and the snooze is set even if the network call hangs.
  await dropDoses(alarm.items.map((i) => i.id));
  if (action === 'snooze') await snoozeItems(alarm.items, alarm.dueAt);

  await Promise.all(
    alarm.items
      .filter((i) => i.id !== TEST_DOSE_ID)
      .map(async (i) => {
        try {
          await api.doses.act(i.id, body, 'notification');
        } catch {
          await cache.enqueueAction(i.id, body);
        }
      }),
  );
}

/** Send actions taken while offline. Safe to call often. */
export async function flushPendingActions(): Promise<void> {
  const pending = await cache.pendingActions();
  for (const p of pending) {
    try {
      await api.doses.act(p.doseId, p.body);
      await cache.dropPending(p.id);
    } catch (e) {
      // keep it queued on network trouble, drop it if the server says it no longer applies
      if (
        e instanceof Error &&
        'status' in e &&
        typeof (e as { status: number }).status === 'number' &&
        (e as { status: number }).status >= 400
      ) {
        await cache.dropPending(p.id);
      } else {
        break;
      }
    }
  }
}

// ---- Permissions and battery setup (design.md Screen 17)

export interface ReminderHealth {
  supported: boolean;
  notifications: boolean;
  exactAlarms: boolean;
  batteryExempt: boolean;
  /** Android 14+ can withhold it: then a locked phone only shows the notification. */
  fullScreen: boolean;
}

export async function getReminderHealth(): Promise<ReminderHealth> {
  const n = getNotifee();
  if (!n)
    return {
      supported: false,
      notifications: false,
      exactAlarms: false,
      batteryExempt: false,
      fullScreen: false,
    };
  const s = await n.default.getNotificationSettings();
  const batteryOptimised = await n.default.isBatteryOptimizationEnabled();
  return {
    supported: true,
    notifications:
      s.authorizationStatus === n.AuthorizationStatus.AUTHORIZED ||
      s.authorizationStatus === n.AuthorizationStatus.PROVISIONAL,
    exactAlarms: s.android.alarm === n.AndroidNotificationSetting.ENABLED,
    batteryExempt: !batteryOptimised,
    fullScreen: getDoseAlarm()?.canUseFullScreenIntent() ?? true,
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  const n = getNotifee();
  if (!n) return false;
  const s = await n.default.requestPermission();
  return s.authorizationStatus === n.AuthorizationStatus.AUTHORIZED;
}

export async function openAlarmSettings(): Promise<void> {
  await getNotifee()?.default.openAlarmPermissionSettings();
}

export async function openBatterySettings(): Promise<void> {
  await getNotifee()?.default.openBatteryOptimizationSettings();
}

/**
 * Everything the chosen kind of reminder needs is on. The alarm opens over the lock screen, which
 * Android 14+ can withhold; a plain notification does not need that.
 */
export function remindersReady(h: ReminderHealth, style: ReminderStyle): boolean {
  return (
    !h.supported ||
    (h.notifications &&
      h.exactAlarms &&
      h.batteryExempt &&
      (style === 'notification' || h.fullScreen))
  );
}

export function openFullScreenSettings(): void {
  getDoseAlarm()?.openFullScreenIntentSettings();
}

/** Fire a sample reminder in 10 seconds so the person hears it before relying on it. */
export async function scheduleTestAlarm(): Promise<void> {
  await ensureChannel();
  const at = Date.now() + 10000;
  await scheduleItems(
    [{ id: TEST_DOSE_ID, medicine: tr('notif.testBody') }],
    new Date(at).toISOString(),
    at,
    TEST_DOSE_ID,
  );
}
