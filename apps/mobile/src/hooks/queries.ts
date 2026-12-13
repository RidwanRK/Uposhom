import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type {
  CircleResponse,
  Dose,
  DoseActionBody,
  Profile,
  QuickDoseBody,
  TodayDosesResponse,
} from '@uposhom/shared';
import { api } from '../api/endpoints';
import { cache } from '../db/cache';
import {
  flushPendingActions,
  refreshReminders,
  cancelDoseAlarm,
  snoozeDoseAlarm,
} from '../notifications/reminders';
import { useSession } from '../store/session';
import { useSettings } from '../store/settings';
import { useTakenHold, withHeld } from '../store/takenHold';
import { onTimeShift } from '../dev/timeShift';

export const qk = {
  circle: ['circle'] as const,
  doses: (pid: string | undefined) => ['doses', pid] as const,
  /** Starts with doses(pid), so invalidating a profile's doses refreshes its ranges too. */
  doseRange: (pid: string | undefined, from: string, days: number) =>
    ['doses', pid, from, days] as const,
  alerts: ['alerts'] as const,
  entitlements: ['entitlements'] as const,
  subscription: ['subscription'] as const,
  reports: ['reports'] as const,
  report: (id: string) => ['report', id] as const,
  insights: (pid: string | undefined) => ['insights', pid] as const,
  settings: ['settings'] as const,
  traces: ['traces'] as const,
  pharmacyMe: ['pharmacyMe'] as const,
  orders: ['orders'] as const,
  order: (id: string) => ['orders', id] as const,
  pharmacyOrders: ['pharmacyOrders'] as const,
  pharmacyDashboard: (days: number) => ['pharmacyOrders', 'dashboard', days] as const,
  pharmacyOrder: (id: string) => ['pharmacyOrders', id] as const,
  /** Confirmed prescriptions of the last year, every profile of the account (checkout, Home). */
  prescriptions: ['orderPrescriptions'] as const,
  /** Starts with `prescriptions`, so a new confirmation refreshes it too. */
  profilePrescriptions: (pid: string | undefined) => ['orderPrescriptions', pid] as const,
  prescription: (id: string | undefined) => ['prescription', id] as const,
};

/**
 * Invalidates every cached query whose data depends on whether the account is Premium / Partner
 * (family circle limits, entitlements, pharmacy partner/priority badges, and pharmacy dashboard).
 * Call after both subscribing and cancelling / opting out.
 */
export function invalidateSubscriptionDependents(qc: {
  invalidateQueries: (opts: { queryKey: readonly unknown[] }) => unknown;
}): void {
  void qc.invalidateQueries({ queryKey: qk.circle });
  void qc.invalidateQueries({ queryKey: qk.entitlements });
  void qc.invalidateQueries({ queryKey: qk.pharmacyMe });
  void qc.invalidateQueries({ queryKey: qk.pharmacyOrders });
}

/** Re-render on a timer, e.g. to flip a dose to "overdue" without a refetch. */
export function useNow(intervalMs = 30000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    // Mock time-shift mode: jump at once when the clock is moved.
    const off = onTimeShift(() => setNow(Date.now()));
    return () => {
      clearInterval(t);
      off();
    };
  }, [intervalMs]);
  return now;
}

/** Load a value from the SQLite cache once, so the first paint needs no network. */
function useCached<T>(load: () => Promise<T | null>, enabled = true): T | undefined {
  const [value, setValue] = useState<T | undefined>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void load().then((v) => alive && v && setValue(v));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return value;
}

export function useCircle() {
  const signedIn = useSession((s) => !!s.accessToken);
  const cached = useCached<CircleResponse>(() => cache.loadCircle(), signedIn);
  return useQuery({
    queryKey: qk.circle,
    enabled: signedIn,
    placeholderData: cached,
    queryFn: async () => {
      try {
        const r = await api.circles.get();
        void cache.saveCircle(r);
        return r;
      } catch (e) {
        const c = await cache.loadCircle();
        if (c) return c;
        throw e;
      }
    },
  });
}

/** The profile whose routine is on screen: the stored choice, else the first profile. */
export function useActiveProfile(): {
  profile: Profile | undefined;
  profiles: Profile[];
  setActive: (id: string) => void;
  isLoading: boolean;
} {
  const { data, isLoading } = useCircle();
  const activeId = useSettings((s) => s.activeProfileId);
  const setActive = useSettings((s) => s.setActiveProfileId);
  // On a member's phone the server sends only what that phone may see, its own profile first.
  const profiles = useMemo(() => data?.profiles ?? [], [data]);
  const profile = profiles.find((p) => p.id === activeId) ?? profiles[0];
  return { profile, profiles, setActive, isLoading };
}

/**
 * A family member's own phone, signed in with the admin's code (role FAMILY_MEMBER). The server
 * limits it; the app shows the simple view: their medicines, their vault, nothing that manages.
 */
export function useMemberPhone(): { member: boolean; memberProfile: Profile | undefined } {
  const member = useSession((s) => s.user?.role === 'FAMILY_MEMBER');
  const { data } = useCircle();
  const id = data?.circle.memberProfileId;
  return { member, memberProfile: id ? data?.profiles.find((p) => p.id === id) : undefined };
}

/** The server's FAMILY_PHONE_LINKING switch: offer a member's own phone and invites by number. */
export function usePhoneLinking(): boolean {
  const { data } = useCircle();
  return data?.circle.phoneLinking ?? false;
}

export type TodayWithSource = TodayDosesResponse & { fromCache?: boolean };

export function useTodayDoses(profileId: string | undefined) {
  const cached = useCached<TodayDosesResponse>(
    () => (profileId ? cache.loadDoses(profileId) : Promise.resolve(null)),
    !!profileId,
  );
  const { data: circle } = useCircle();

  const q = useQuery<TodayWithSource>({
    queryKey: qk.doses(profileId),
    enabled: !!profileId,
    placeholderData: cached ? { ...cached, fromCache: true } : undefined,
    refetchInterval: 60_000,
    queryFn: async () => {
      await flushPendingActions();
      try {
        const r = await api.doses.today(profileId, 2);
        void cache.saveDoses(profileId!, r);
        return r;
      } catch (e) {
        const c = await cache.loadDoses(profileId!);
        if (c) return { ...c, fromCache: true };
        throw e;
      }
    },
  });

  // What the server says changed (these doses or the family): bring the device alarms up to date.
  useEffect(() => {
    if (q.data && !q.data.fromCache) void refreshReminders();
  }, [q.data, circle]);

  return q;
}

/**
 * `days` days of doses from `from` (YYYY-MM-DD in Dhaka) for the Schedule tab: past days with what
 * was answered, and the days ahead. Home keeps useTodayDoses (offline cache and device alarms).
 */
export function useDoseRange(profileId: string | undefined, from: string, days: number) {
  return useQuery({
    queryKey: qk.doseRange(profileId, from, days),
    enabled: !!profileId,
    refetchInterval: 60_000,
    queryFn: async () => {
      await flushPendingActions();
      return api.doses.today(profileId, days, from);
    },
  });
}

/**
 * Whether the account has confirmed any prescription in the last year, for any of its profiles
 * (typed-in medicines count: they are confirmed the same way). Home shows Getting started only on
 * a clear false, never while this loads or after it fails, so someone who has used the app never
 * sees the first-run steps. A member's phone never asks: adding medicines is the admin's.
 */
export function useHasPrescriptions() {
  const member = useSession((s) => s.user?.role === 'FAMILY_MEMBER');
  return useQuery({
    queryKey: qk.prescriptions,
    enabled: !member,
    queryFn: () => api.orders.prescriptions(),
    select: (r) => r.prescriptions.length > 0,
    staleTime: 5 * 60_000,
  });
}

/** A profile's confirmed prescriptions, switched on or off (Vault). */
export function usePrescriptions(profileId: string | undefined) {
  return useQuery({
    queryKey: qk.profilePrescriptions(profileId),
    enabled: !!profileId,
    queryFn: () => api.prescriptions.list(profileId!),
  });
}

/** One confirmed prescription with its clinical notes and bilingual summary. */
export function usePrescription(id: string | undefined) {
  return useQuery({
    queryKey: qk.prescription(id),
    enabled: !!id,
    queryFn: () => api.prescriptions.get(id!),
  });
}

/** Switches a prescription off or on, then brings every list of medicines and the alarms along. */
export function useSetPrescriptionActive(profileId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.prescriptions.setActive(id, active),
    onSettled: (_data, _err, vars) => {
      // The server's doses changed: cancel or set this phone's alarms to match.
      void refreshReminders();
      void qc.invalidateQueries({ queryKey: qk.doses(profileId) });
      void qc.invalidateQueries({ queryKey: qk.circle });
      void qc.invalidateQueries({ queryKey: qk.alerts });
      void qc.invalidateQueries({ queryKey: qk.prescription(vars.id) });
      // Returned: the switch stays busy until the list says what happened.
      return qc.invalidateQueries({ queryKey: qk.prescriptions });
    },
  });
}

/** The doses as the person sees them: one just marked taken counts as taken before it is sent. */
export function useHeldDoses(doses: Dose[]): Dose[] {
  const held = useTakenHold((s) => s.held);
  return useMemo(() => withHeld(doses, held), [doses, held]);
}

/** Answers a dose. For "I took it" use useTakeDose, which gives a few seconds to undo first. */
export function useDoseAction(profileId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ dose, body }: { dose: Dose; body: DoseActionBody }) => {
      try {
        return await api.doses.act(dose.id, body);
      } catch (e) {
        // Offline: keep the action and apply it when the phone is back online.
        if (e instanceof Error && 'isNetwork' in e && (e as { isNetwork: boolean }).isNetwork) {
          await cache.enqueueAction(dose.id, body);
          return null;
        }
        throw e;
      }
    },
    onMutate: async ({ dose, body }) => {
      // Every list of this profile's doses (Home's today, the Schedule tab's ranges) at once. The
      // dose's own profile: another one may be on screen by the time a held answer is sent.
      const key = qk.doses(dose.profileId ?? profileId);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueriesData<TodayWithSource>({ queryKey: key });
      const status =
        body.action === 'TAKEN' ? 'TAKEN' : body.action === 'SKIP' ? 'SKIPPED' : 'SNOOZED';
      qc.setQueriesData<TodayWithSource>({ queryKey: key }, (old) =>
        old
          ? {
              ...old,
              doses: old.doses.map((d) =>
                d.id === dose.id
                  ? {
                      ...d,
                      status,
                      takenAt: body.action === 'TAKEN' ? new Date().toISOString() : d.takenAt,
                    }
                  : d,
              ),
            }
          : old,
      );
      if (body.action !== 'SNOOZE') void cancelDoseAlarm(dose.id);
      return { prev };
    },
    // Snooze rings again on this phone, once the server (or the offline queue) has the answer.
    onSuccess: async (_r, { dose, body }) => {
      if (body.action !== 'SNOOZE') return;
      const owner = dose.profileId ?? profileId;
      const name = qc
        .getQueryData<CircleResponse>(qk.circle)
        ?.profiles.find((p) => p.id === owner)?.name;
      await snoozeDoseAlarm({ ...dose, profileId: owner }, name).catch(() => undefined);
    },
    onError: (_e, _v, ctx) => {
      for (const [key, data] of ctx?.prev ?? []) qc.setQueryData(key, data);
    },
    onSettled: (_r, _e, { dose }) => {
      // The server has the answer now, whatever a refresh running during the tap was told.
      void refreshReminders();
      void qc.invalidateQueries({ queryKey: qk.doses(dose.profileId ?? profileId) });
      void qc.invalidateQueries({ queryKey: qk.circle });
      void qc.invalidateQueries({ queryKey: qk.alerts });
    },
  });
}

/** "I just took it": logs a medicine on no schedule as taken now, then refreshes the day. */
export function useQuickDose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ profileId, body }: { profileId: string; body: QuickDoseBody }) =>
      api.doses.quick(profileId, body),
    onSuccess: (_r, { profileId }) => {
      void qc.invalidateQueries({ queryKey: qk.doses(profileId) });
      void qc.invalidateQueries({ queryKey: qk.circle });
    },
  });
}

/** Caregiver alerts. A member's phone gets none: they are for the people who look after them. */
export function useAlerts() {
  const member = useSession((s) => s.user?.role === 'FAMILY_MEMBER');
  return useQuery({
    queryKey: qk.alerts,
    enabled: !member,
    queryFn: () => api.alerts.list(),
    refetchInterval: 60_000,
  });
}

export function useEntitlements() {
  // Billing is the admin's: a member's phone never asks.
  const member = useSession((s) => s.user?.role === 'FAMILY_MEMBER');
  return useQuery({
    queryKey: qk.entitlements,
    enabled: !member,
    queryFn: () => api.billing.entitlements(),
  });
}

export function useSubscription(poll = false) {
  return useQuery({
    queryKey: qk.subscription,
    queryFn: () => api.billing.subscriptionStatus(),
    // While waiting for the subscriber's SMS reply (up to 60 minutes): often enough to feel instant.
    refetchInterval: poll ? 5000 : false,
  });
}

/**
 * Whether the signed-in account is on Premium, by the server's own gate (circle tier and
 * entitlements both come from it). Never from a tap: the Premium screen refetches both once the
 * subscription says ACTIVE, so the badge appears right after the code is verified.
 */
export function usePremium(): boolean {
  const { data: circle } = useCircle();
  const { data: entitlements } = useEntitlements();
  return circle?.circle.tier === 'PREMIUM' || entitlements?.tier === 'PREMIUM';
}

/** Role of the signed-in person on a profile: viewers can look but not act. */
export function canActOn(profile: Profile | undefined): boolean {
  return profile?.myRole !== 'VIEWER';
}
