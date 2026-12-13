import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dose } from '@uposhom/shared';
import {
  DOUBLE_TAP_MS,
  UNDO_MS,
  flushTaken,
  holdTaken,
  undoTaken,
  useTakenHold,
  withHeld,
} from './takenHold';

const held = () => useTakenHold.getState().held;
const dose: Dose = {
  id: 'd1',
  dueAt: '2026-12-13T08:30:00+06:00',
  medicine: 'Napa 500mg',
  status: 'SCHEDULED',
};

describe('holdTaken', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(async () => {
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  it('shows the dose as taken at once, and sends the answer only after the undo time', async () => {
    const answer = vi.fn(async () => undefined);
    holdTaken('d1', answer);
    expect(withHeld([dose], held())[0]).toMatchObject({ status: 'TAKEN' });
    await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
    expect(answer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(held()).toEqual({});
  });

  it('undo opens the dose again and nothing is ever sent', async () => {
    const answer = vi.fn(async () => undefined);
    holdTaken('d1', answer);
    await vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS);
    undoTaken('d1');
    expect(withHeld([dose], held())[0]).toEqual(dose);
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(answer).not.toHaveBeenCalled();
  });

  it('a double tap neither undoes it nor sends it twice', async () => {
    const answer = vi.fn(async () => undefined);
    holdTaken('d1', answer);
    await vi.advanceTimersByTimeAsync(150);
    undoTaken('d1');
    holdTaken('d1', answer);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('flush sends at once; the dose stays taken, with no undo, until the answer is in', async () => {
    let done = () => {};
    const answer = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
    holdTaken('d1', answer);
    await vi.advanceTimersByTimeAsync(1000);
    flushTaken();
    expect(answer).toHaveBeenCalledTimes(1);
    undoTaken('d1');
    expect(held().d1).toMatchObject({ sending: true });
    done();
    await vi.advanceTimersByTimeAsync(0);
    expect(held()).toEqual({});
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('a refused answer lets go of the dose, so the list shows it open again', async () => {
    holdTaken('d1', () => Promise.reject(new Error('DOSE_CLOSED')));
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(held()).toEqual({});
  });
});
