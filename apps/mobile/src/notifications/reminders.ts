import type { CircleResponse, Dose, Profile } from '@uposhom/shared';
import { api } from '../api/endpoints';
import { cache } from '../db/cache';
import { tr } from '../i18n';
import { useSession } from '../store/session';
import { settingsHydrated, useSettings } from '../store/settings';
import { dhakaDateKey, formatTimeBn } from '../utils/dates';
import { getDoseAlarm } from './doseAlarm';
import { getNotifee, type NotifeeModule } from './notifee';
import { medicineNames } from '../utils/drug';

/** Channel id fixed by Master Plan section 17 D. Used only when the native alarm module is missing. */
export const CHANNEL_ID = 'medication_reminders';
/**
 * The ringing channel (alarm sound on the alarm volume). A new id because Android never lets the
 * sound of an existing channel change.
 */
export const ALARM_CHANNEL_ID = 'medication_reminders_alarm';
/** Marks a dose alarm's data and its full-screen intent (read natively by DoseAlarmPackage). */
export const ALARM_MARKER = 'dose-alarm';
export const SNOOZE_MINUTES = 15;
const SNOOZE_SUFFIX = ':snooze';
/** The battery setup screen's sample alarm: rings and snoozes, but is never sent to the server. */
export const TEST_DOSE_ID = 'test:alarm';
/** The most days GET /doses/today returns (the API's DOSE_RULES.maxTodayDays). */
export const REMINDER_DAYS = 14;
const HORIZON_MS = REMINDER_DAYS * 24 * 60 * 60 * 1000;
/** Android allows an app 500 pending alarms: leave room for snoozes. The soonest doses win. */
export const MAX_ALARMS = 400;

export type ReminderAction = 'taken' | 'snooze' | 'skip';

type AlarmDose = Pick<Dose, 'id' | 'medicine' | 'medicineBn' | 'dueAt' | 'profileId'>;

/** A dose whose alarm is sounding now. */
export interface RingingAlarm {
  notificationId: string;
  dose: AlarmDose;
  profileName?: string;
  /** What the notification carried: handleReminderAction takes it as it is. */
  data: Record<string, unknown>;
}

const doseIdOf = (notificationId: string) =>
  notificationId.endsWith(SNOOZE_SUFFIX)
    ? notificationId.slice(0, -SNOOZE_SUFFIX.length)
    : notificationId;

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v !== '' ? v : undefined;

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
  const native = getDoseAlarm();
  if (native) {
    native.createAlarmChannel(ALARM_CHANNEL_ID, tr('notif.channelName'));
    return;
  }
  await n.default.createChannel({
    id: CHANNEL_ID,
    name: tr('notif.channelName'),
    importance: n.AndroidImportance.HIGH,
    vibration: true,
    sound: 'default',
    bypassDnd: false,
  });
}

/**
 * The alarm itself: the sound loops until the notification is cancelled, it cannot be swiped away,
 * and on a locked or idle phone it opens the alarm screen.
 */
function buildNotification(n: NotifeeModule, id: string, dose: AlarmDose, profileName?: string) {
  return {
    id,
    title: tr('notif.title'),
    body: `${formatTimeBn(dose.dueAt)} · ${medicineNames(dose.medicine, dose.medicineBn).primary}${profileName ? ` (${profileName})` : ''}`,
    // Everything a snooze or the alarm screen needs, since either may run with the app closed.
    data: {
      kind: ALARM_MARKER,
      doseId: doseIdOf(dose.id),
      profileId: dose.profileId ?? '',
      medicine: dose.medicine,
      medicineBn: dose.medicineBn ?? '',
      dueAt: dose.dueAt,
      profileName: profileName ?? '',
    },
    android: {
      channelId: getDoseAlarm() ? ALARM_CHANNEL_ID : CHANNEL_ID,
      importance: n.AndroidImportance.HIGH,
      category: n.AndroidCategory.ALARM,
      smallIcon: 'ic_launcher',
      loopSound: true,
      ongoing: true,
      autoCancel: false,
      lightUpScreen: true,
      pressAction: { id: 'default', launchActivity: 'default' },
      fullScreenAction: { id: 'default', launchActivity: 'default', mainComponent: ALARM_MARKER },
      actions: [
        { title: tr('notif.taken'), pressAction: { id: 'taken' } },
        { title: tr('notif.snooze'), pressAction: { id: 'snooze' } },
      ],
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

/** Schedule one exact alarm. Idempotent: the same id replaces the earlier trigger. */
export async function scheduleDoseAlarm(
  dose: AlarmDose,
  profileName?: string,
  atMs?: number,
  idSuffix = '',
): Promise<void> {
  const n = getNotifee();
  if (!n) return;
  const timestamp = atMs ?? new Date(dose.dueAt).getTime();
  if (timestamp <= Date.now()) return;
  await arm(
    n,
    buildNotification(n, `${dose.id}${idSuffix}`, dose, profileName),
    timestamp,
    await canScheduleExact(n),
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

/**
 * Bring the on-device alarms in line with the server's dose events. The app only schedules what the
 * server returned; it never computes a dose time itself. Notifee re-registers triggers after a
 * reboot.
 *
 * `ringFor` is every profile this phone rings for; alarms of any other are removed. `fetched` are
 * those of them whose doses are all in `doses`: the alarms of the rest are left as they are.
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
  const triggers = (await n.default.getTriggerNotifications()).map((t) => t.notification);
  const pending = new Set(triggers.map((t) => t.id ?? ''));
  const snoozed = new Set([...pending].filter((id) => id.endsWith(SNOOZE_SUFFIX)).map(doseIdOf));

  // Answered somewhere else (an SMS reply, another phone): stop ringing and drop the snooze.
  const ringing = new Set((await findRingingAlarms()).map((a) => a.dose.id));
  for (const d of doses) {
    const answered = d.status === 'TAKEN' || d.status === 'TAKEN_LATE' || d.status === 'SKIPPED';
    if (answered && (ringing.has(d.id) || snoozed.has(d.id))) await cancelDoseAlarm(d.id);
  }

  const ring = new Set(ringFor);
  const known = new Set(fetched);

  // Gone from the server's list (its prescription was switched off): stop its ringing and drop its
  // snooze. Only for the days the list covers, which start today.
  const listed = new Set(doses.map((d) => d.id));
  const waiting = [
    ...(await findRingingAlarms()),
    ...triggers
      .filter((t) => t.id?.endsWith(SNOOZE_SUFFIX))
      .map((t) => alarmFrom(t.id!, t.data as Record<string, unknown> | undefined)),
  ];
  for (const a of waiting) {
    const owner = a?.dose.profileId;
    if (!a || !owner || !known.has(owner) || listed.has(a.dose.id)) continue;
    if (dhakaDateKey(a.dose.dueAt) >= dhakaDateKey(now)) await cancelDoseAlarm(a.dose.id);
  }
  const unanswered = doses.filter((d) => d.status === 'SCHEDULED' || d.status === 'SNOOZED');
  // Due but not delivered yet (an inexact alarm runs late): its trigger must stay.
  const due = new Set(
    unanswered.filter((d) => new Date(d.dueAt).getTime() <= now).map((d) => d.id),
  );
  // Alarms of a profile that could not be fetched stay, and count towards the limit.
  const untouched = triggers.filter((t) => {
    const owner = text(t.data?.profileId);
    return !!owner && ring.has(owner) && !known.has(owner);
  }).length;
  const upcoming = unanswered
    .map((d) => ({ dose: d, at: new Date(d.dueAt).getTime() }))
    // A pending snooze is this dose's next ring: a second alarm would only double it.
    .filter(({ dose, at }) => !snoozed.has(dose.id) && at > now && at < now + HORIZON_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, Math.max(0, MAX_ALARMS - untouched));

  const wanted = new Set(upcoming.map((u) => u.dose.id));
  const everyone = ringFor.every((id) => known.has(id));
  const stale = triggers
    .filter((t) => {
      const id = t.id ?? '';
      if (!id || id.startsWith(TEST_DOSE_ID)) return false;
      const owner = text(t.data?.profileId);
      // A profile this phone no longer rings for: its snoozes go too.
      if (owner && !ring.has(owner)) return true;
      if (id.endsWith(SNOOZE_SUFFIX) || wanted.has(id) || due.has(id)) return false;
      return owner ? known.has(owner) : everyone;
    })
    .map((t) => t.id as string);
  if (stale.length) await n.default.cancelTriggerNotifications(stale);

  const exact = await canScheduleExact(n);
  for (const { dose, at } of upcoming) {
    const name = dose.profileId ? profileNames[dose.profileId] : undefined;
    const notification = buildNotification(n, dose.id, dose, name);
    // Already set and unchanged: a fortnight of alarms is not rewritten on every refresh.
    const same = armed.get(dose.id) === JSON.stringify([at, exact, notification]);
    if (!same || !pending.has(dose.id)) await arm(n, notification, at, exact);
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
  for (const a of await findRingingAlarms()) await n.default.cancelNotification(a.notificationId);
  notifyAlarmsChanged();
}

/** Signing out: nothing keeps ringing for an account this phone has left. Call after it. */
export async function cancelAllReminders(): Promise<void> {
  // A refresh still writing alarms would put some back.
  await syncing?.catch(() => undefined);
  await removeAllAlarms();
}

/** Stop this dose's alarm: the one ringing now and any still waiting, snoozed or not. */
export async function cancelDoseAlarm(doseId: string): Promise<void> {
  const n = getNotifee();
  if (!n) return;
  const wasRinging = (await findRingingAlarms()).some((a) => a.dose.id === doseId);
  await n.default.cancelNotification(doseId);
  await n.default.cancelNotification(`${doseId}${SNOOZE_SUFFIX}`);
  // A failure here must not stop the caller from setting the snooze.
  if (wasRinging) await ringNextAlarm(doseId).catch(() => undefined);
  notifyAlarmsChanged();
}

/** Stop the ringing and ring this dose again in 15 minutes. */
export async function snoozeDoseAlarm(dose: AlarmDose, profileName?: string): Promise<void> {
  await cancelDoseAlarm(dose.id);
  await scheduleDoseAlarm(
    dose,
    profileName,
    Date.now() + SNOOZE_MINUTES * 60 * 1000,
    SNOOZE_SUFFIX,
  );
}

function alarmFrom(
  notificationId: string,
  data: Record<string, unknown> | undefined,
): RingingAlarm | null {
  const doseId = text(data?.doseId);
  if (!data || data.kind !== ALARM_MARKER || !doseId) return null;
  const medicineBn = text(data.medicineBn);
  const profileId = text(data.profileId);
  const profileName = text(data.profileName);
  return {
    notificationId,
    dose: {
      id: doseId,
      medicine: text(data.medicine) ?? '',
      dueAt: text(data.dueAt) ?? new Date().toISOString(),
      ...(medicineBn ? { medicineBn } : {}),
      ...(profileId ? { profileId } : {}),
    },
    ...(profileName ? { profileName } : {}),
    data,
  };
}

/** The dose alarms sounding now, one per dose. */
export async function findRingingAlarms(): Promise<RingingAlarm[]> {
  const n = getNotifee();
  if (!n) return [];
  const byDose = new Map<string, RingingAlarm>();
  for (const shown of await n.default.getDisplayedNotifications()) {
    const alarm = alarmFrom(
      shown.id ?? shown.notification.id ?? '',
      shown.notification.data as Record<string, unknown> | undefined,
    );
    if (alarm) byDose.set(alarm.dose.id, alarm);
  }
  return [...byDose.values()].sort((a, b) => a.dose.dueAt.localeCompare(b.dose.dueAt));
}

/**
 * Android plays one notification sound at a time: when several medicines are due together and one is
 * answered, the next one is posted again so that it is heard.
 */
async function ringNextAlarm(answeredDoseId: string): Promise<void> {
  const n = getNotifee();
  if (!n) return;
  const next = (await findRingingAlarms()).find((a) => a.dose.id !== answeredDoseId);
  if (!next) return;
  await n.default.displayNotification(
    buildNotification(n, next.notificationId, next.dose, next.profileName),
  );
}

/** With the app closed nothing has loaded the session or the chosen language yet. */
async function ensureAppStateLoaded() {
  const s = useSession.getState();
  if (!s.hydrated) await s.hydrate();
  if (!settingsHydrated()) await useSettings.persist.rehydrate();
}

/**
 * Taken / Snooze 15m pressed on an alarm, on its screen or its notification, in the foreground or
 * with the app closed. Calls the same dose action API as the in-app buttons. If the phone is offline
 * the action is queued in SQLite and sent on the next open. 'skip' stays for older notifications.
 */
export async function handleReminderAction(
  action: ReminderAction,
  data: Record<string, unknown> | undefined,
): Promise<void> {
  const doseId = text(data?.doseId);
  if (!doseId) return;
  await ensureAppStateLoaded();
  const body =
    action === 'taken'
      ? ({ action: 'TAKEN' } as const)
      : action === 'snooze'
        ? ({ action: 'SNOOZE', snoozeMinutes: SNOOZE_MINUTES } as const)
        : ({ action: 'SKIP' } as const);

  // The phone first, so the sound stops and the snooze is set even if the network call hangs.
  if (action === 'snooze') {
    const alarm = alarmFrom(doseId, { ...data, kind: ALARM_MARKER });
    if (alarm) await snoozeDoseAlarm(alarm.dose, alarm.profileName);
  } else {
    await cancelDoseAlarm(doseId);
  }

  if (doseId === TEST_DOSE_ID) return;
  try {
    await api.doses.act(doseId, body, 'notification');
  } catch {
    await cache.enqueueAction(doseId, body);
  }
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

export function openFullScreenSettings(): void {
  getDoseAlarm()?.openFullScreenIntentSettings();
}

/** Fire a sample reminder in 10 seconds so the person hears it before relying on it. */
export async function scheduleTestAlarm(): Promise<void> {
  await ensureChannel();
  await scheduleDoseAlarm(
    {
      id: TEST_DOSE_ID,
      medicine: tr('notif.testBody'),
      dueAt: new Date(Date.now() + 10000).toISOString(),
    },
    undefined,
    Date.now() + 10000,
  );
}
