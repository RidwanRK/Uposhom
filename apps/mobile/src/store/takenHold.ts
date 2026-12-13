import { create } from 'zustand';
import type { Dose } from '@uposhom/shared';

/** How long a dose marked "I took it" can be taken back before the answer is sent. */
export const UNDO_MS = 8_000;
/** Undo appears where "I took it" was: the second tap of a double tap must not take it back. */
export const DOUBLE_TAP_MS = 600;

interface Held {
  /** When it was tapped (ISO), shown as the time it was taken. */
  takenAt: string;
  /** The answer is on its way: still shown as taken, but too late to take back. */
  sending: boolean;
}

/**
 * Doses just marked as taken, by id. The answer waits here for UNDO_MS instead of going to the
 * server at once: an answered dose is closed there (its reminders and the family alert stop), so a
 * wrong tap is only free to take back before it is sent.
 */
export const useTakenHold = create<{ held: Record<string, Held> }>(() => ({ held: {} }));

const waiting = new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => void }>();

const put = (id: string, entry: Held | null) =>
  useTakenHold.setState(({ held }) => {
    const next = { ...held };
    if (entry) next[id] = entry;
    else delete next[id];
    return { held: next };
  });

/** Shows the dose as taken now, and runs `answer` once the time to undo is over. */
export function holdTaken(doseId: string, answer: () => Promise<unknown>): void {
  if (useTakenHold.getState().held[doseId]) return;
  const takenAt = new Date().toISOString();
  put(doseId, { takenAt, sending: false });
  const send = () => {
    const w = waiting.get(doseId);
    if (!w) return;
    clearTimeout(w.timer);
    waiting.delete(doseId);
    put(doseId, { takenAt, sending: true });
    // Whether it worked is the mutation's to show; the dose list has the result by now.
    void answer()
      .catch(() => undefined)
      .finally(() => put(doseId, null));
  };
  waiting.set(doseId, { timer: setTimeout(send, UNDO_MS), send });
}

/** Takes the tap back: nothing was sent, so the dose is simply open again. */
export function undoTaken(doseId: string): void {
  const w = waiting.get(doseId);
  const entry = useTakenHold.getState().held[doseId];
  if (!w || !entry || Date.now() - Date.parse(entry.takenAt) < DOUBLE_TAP_MS) return;
  clearTimeout(w.timer);
  waiting.delete(doseId);
  put(doseId, null);
}

/** Sends every waiting answer now: the app is going to the background and may be closed there. */
export function flushTaken(): void {
  for (const { send } of [...waiting.values()]) send();
}

/** The list as the person sees it: a held dose counts as taken. */
export function withHeld(doses: Dose[], held: Record<string, Held>): Dose[] {
  return doses.map((d) => {
    const h = held[d.id];
    return h && d.status !== 'TAKEN' && d.status !== 'TAKEN_LATE'
      ? { ...d, status: 'TAKEN' as const, takenAt: h.takenAt }
      : d;
  });
}
