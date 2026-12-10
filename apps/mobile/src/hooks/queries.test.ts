import { describe, expect, it, vi } from 'vitest';

vi.mock('../api/endpoints', () => ({ api: {} }));
vi.mock('../db/cache', () => ({ cache: {} }));
vi.mock('../notifications/reminders', () => ({
  flushPendingActions: vi.fn(),
  refreshReminders: vi.fn(),
  cancelDoseAlarm: vi.fn(),
}));
vi.mock('../store/session', () => ({ useSession: vi.fn() }));
vi.mock('../store/settings', () => ({ useSettings: vi.fn() }));
vi.mock('../dev/timeShift', () => ({ onTimeShift: vi.fn() }));

import { invalidateSubscriptionDependents, qk } from './queries';

describe('invalidateSubscriptionDependents', () => {
  it('invalidates pharmacyMe and pharmacyOrders (including dashboard) alongside circle and entitlements', () => {
    const invalidateQueries = vi.fn();
    invalidateSubscriptionDependents({ invalidateQueries });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: qk.circle });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: qk.entitlements });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: qk.pharmacyMe });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: qk.pharmacyOrders });
    // Verify pharmacyDashboard shares the pharmacyOrders prefix so prefix invalidation refreshes it.
    expect(qk.pharmacyDashboard(7)[0]).toBe(qk.pharmacyOrders[0]);
    expect(qk.pharmacyDashboard(30)[0]).toBe(qk.pharmacyOrders[0]);
  });
});
