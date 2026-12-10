import { getNotifee } from './notifee';
import {
  ALARM_MARKER,
  handleReminderAction,
  refreshReminders,
  type ReminderAction,
} from './reminders';

/**
 * Registered at app start (index.ts), before the UI mounts, so Taken / Snooze / Skip pressed on a
 * reminder work with the app closed. Foreground presses are handled in app/_layout.tsx.
 *
 * Every alarm that rings also fetches the schedule again, so the alarms set ahead do not run out
 * while the app stays closed.
 */
const n = getNotifee();
if (n) {
  n.default.onBackgroundEvent(async ({ type, detail }) => {
    const data = detail.notification?.data as Record<string, unknown> | undefined;
    if (type === n.EventType.DELIVERED && data?.kind === ALARM_MARKER) await refreshReminders();
    if (type !== n.EventType.ACTION_PRESS) return;
    const id = detail.pressAction?.id;
    if (id === 'taken' || id === 'snooze' || id === 'skip') {
      await handleReminderAction(id as ReminderAction, data);
    }
  });
}
