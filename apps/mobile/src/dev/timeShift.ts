import { Platform } from 'react-native';
import { USE_MOCK } from '../api/config';

/**
 * Time-shift mode, mock builds only (never against a real API): the whole app's clock runs at an
 * offset from the device's, so the Home sky, the greeting, "opens 30 minutes before" locks and the
 * mock server's late / missed logic can be tried at any hour without waiting or touching the phone's
 * settings. `Date` itself is swapped, so every `Date.now()` and `new Date()` in the app (and the
 * in-app mock API) follows. Set from the floating clock (TimeShiftPanel).
 *
 * The offset is kept in localStorage on web so a reload stays at the chosen time; on a phone it
 * lasts until the app restarts.
 */

export const timeShiftEnabled = USE_MOCK;

const KEY = 'uposhom.mockTimeShift';
const RealDate = Date;
let offset = 0;
const listeners = new Set<() => void>();

const storage = (): Storage | null =>
  Platform.OS === 'web' && typeof localStorage !== 'undefined' ? localStorage : null;

/** The device's own time, ignoring the shift. */
export const realNow = (): number => RealDate.now();

export const getTimeShift = (): number => offset;

/** Moves the app's clock to `ms` away from real time (0 is real time) and tells every listener. */
export function setTimeShift(ms: number): void {
  if (!timeShiftEnabled) return;
  offset = Math.round(ms);
  if (offset === 0) storage()?.removeItem(KEY);
  else storage()?.setItem(KEY, String(offset));
  for (const l of listeners) l();
}

/** Called after every change of the shift. Returns the unsubscribe. */
export function onTimeShift(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function install(): void {
  offset = Number(storage()?.getItem(KEY) ?? 0) || 0;
  // A stand-in for Date: no arguments means "now" (shifted); anything else is a plain Date. It shares
  // Date's prototype, so `instanceof Date` and every method still work.
  function ShiftedDate(this: unknown, ...args: unknown[]): Date | string {
    const date = args.length
      ? (Reflect.construct(RealDate, args) as Date)
      : new RealDate(RealDate.now() + offset);
    // Called without `new`, Date returns a string.
    return new.target ? date : date.toString();
  }
  ShiftedDate.prototype = RealDate.prototype;
  Object.assign(ShiftedDate, {
    now: () => RealDate.now() + offset,
    parse: RealDate.parse,
    UTC: RealDate.UTC,
  });
  globalThis.Date = ShiftedDate as unknown as DateConstructor;
}

if (timeShiftEnabled) install();
