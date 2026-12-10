import { describe, expect, it, vi } from 'vitest';
import {
  alertsResponse,
  attachablePrescriptionsResponse,
  prescriptionSummary,
  prescriptionsResponse,
  type ConfirmItem,
} from '@uposhom/shared';
import { createMemoryDomainStore } from '../src/domain/memory.js';
import { memberMayCall, pharmacyMayCall } from '../src/auth/guard.js';
import type { LinkRole } from '@uposhom/shared';
import { nextId, settle, OTHER, SUB } from './platform.js';
import { domainHarness } from './domain-harness.js';

// Harness clock starts 2026-11-22T10:00:00Z = 16:00 Dhaka. 1+0+1 PC is due 21:30, then 08:30.
const at = (local: string) => new Date(`2026-11-${local}:00+06:00`);

const OLD: ConfirmItem = {
  brandName: 'Napa Extra',
  dosageStrength: '500mg',
  form: 'Tablet',
  parsedPattern: '1+0+1',
  mealRelation: 'PC',
  durationDays: 7,
  isCritical: true,
  pillCount: 6, // runs out within the course, so there is a refill date
};
const NEW: ConfirmItem = {
  ...OLD,
  brandName: 'Losartan',
  dosageStrength: '50mg',
  isCritical: false,
  pillCount: 100,
};

async function setup() {
  const store = createMemoryDomainStore();
  const h = await domainHarness({ store });
  vi.spyOn(h.app.services.subscriptions, 'isPremium').mockResolvedValue(true);
  const patient = await h.addUser(SUB);
  const carer = await h.addUser(OTHER, { msisdn: '8801711111111' });
  const self = (await h.api(patient, 'GET', '/circles')).json().profiles[0];
  const linkCarer = (role: LinkRole = 'CAREGIVER') =>
    store.profiles.addLink({
      id: nextId(),
      userId: carer.id,
      profileId: self.id,
      role,
      isSecondaryCaregiver: false,
      createdAt: h.clock.now,
    });
  const confirm = async (item: ConfirmItem) =>
    (
      await h.api(patient, 'POST', '/prescriptions/new/confirm', {
        profileId: self.id,
        items: [item],
      })
    ).json().prescriptionId as string;
  const switchTo = (id: string, active: boolean, user = patient) =>
    h.api(user, 'PUT', `/prescriptions/${id}/active`, { active });
  const list = async () =>
    prescriptionsResponse.parse(
      (await h.api(patient, 'GET', `/profiles/${self.id}/prescriptions`)).json(),
    ).prescriptions;
  const today = async () =>
    (await h.api(patient, 'GET', '/doses/today?days=3')).json() as {
      doses: Array<{ id: string; medicine: string; dueAt: string; status: string }>;
      adherenceRate: number | null;
    };
  const tickAt = async (local: string) => {
    h.clock.now = at(local);
    await h.app.ladder.tick();
    await settle(h);
  };
  const sms = () => h.applink.sendSms.mock.calls.map((c) => (c as unknown as [string, string])[1]);
  return { h, store, patient, carer, self, linkCarer, confirm, switchTo, list, today, tickAt, sms };
}

describe('switching a prescription off and on', () => {
  it('lists confirmed prescriptions with their medicines, and which are on', async () => {
    const t = await setup();
    const old = await t.confirm(OLD);
    t.h.clock.now = at('22T17:00');
    const fresh = await t.confirm(NEW);

    const res = await t.switchTo(old, false);
    expect(res.statusCode).toBe(200);
    expect(prescriptionSummary.parse(res.json())).toMatchObject({ id: old, active: false });
    expect(await t.list()).toMatchObject([
      { id: fresh, active: true, items: [{ brandName: 'Losartan', pattern: '1+0+1' }] },
      { id: old, active: false, confirmedAt: '2026-11-22T16:00:00+06:00' },
    ]);
    const audit = await t.store.audit.listForProfile(t.self.id);
    expect(audit.map((a) => a.action)).toEqual(['PRESCRIPTION_SWITCHED_OFF']);
    await t.h.app.close();
  });

  it('off: no doses, reminders, alerts or refills; on: only the doses still to come', async () => {
    const t = await setup();
    await t.linkCarer();
    const old = await t.confirm(OLD);
    await t.confirm(NEW);
    const before = (await t.today()).doses.filter((d) => d.medicine.startsWith('Napa'));
    expect(before.length).toBeGreaterThan(2);

    await t.switchTo(old, false);
    expect((await t.today()).doses.map((d) => d.medicine)).not.toContain('Napa Extra 500mg');

    // Past the first dose's whole ladder: only the other medicine is reminded about.
    await t.tickAt('22T21:30');
    await t.tickAt('22T22:10');
    expect(t.sms()).toHaveLength(1);
    expect(t.sms()[0]).toContain('Losartan');
    for (const day of ['23T09:00', '24T09:00', '25T09:00']) {
      t.h.clock.now = at(day);
      expect(await t.h.app.careJobs.refills()).toEqual({ items: 0 });
    }
    const inbox = alertsResponse.parse((await t.h.api(t.carer, 'GET', '/alerts')).json());
    expect(inbox.alerts).toEqual([]);

    // A phone that still rang for it cannot record anything.
    const late = await t.h.api(t.patient, 'POST', `/doses/${before[0]!.id}/action`, {
      action: 'TAKEN',
    });
    expect(late.statusCode).toBe(409);

    // Two days later, on again: the Napa doses that fell in between are gone, not missed.
    t.h.clock.now = at('24T12:00');
    await t.switchTo(old, true);
    const after = (await t.h.api(t.patient, 'GET', '/doses/today?days=7&from=2026-11-22')).json()
      .doses as Array<{ id: string; medicine: string; dueAt: string; status: string }>;
    const napa = after.filter((d) => d.medicine.startsWith('Napa'));
    expect(napa.map((d) => d.dueAt)[0]).toBe('2026-11-24T21:30:00+06:00');
    expect(napa.every((d) => d.status === 'SCHEDULED')).toBe(true);
    // The times are the ones it had: same ids as before.
    expect(before.map((d) => d.id)).toEqual(
      expect.arrayContaining(napa.slice(0, 1).map((d) => d.id)),
    );
    await t.h.app.close();
  });

  it('keeps recorded history, and the off period does not lower adherence', async () => {
    const t = await setup();
    const old = await t.confirm(OLD);
    t.h.clock.now = at('22T21:30');
    const first = (await t.today()).doses[0]!;
    await t.h.api(t.patient, 'POST', `/doses/${first.id}/action`, { action: 'TAKEN' });

    await t.switchTo(old, false);
    await t.tickAt('24T12:00');
    expect((await t.today()).adherenceRate).toBe(100);
    await t.switchTo(old, true);
    expect((await t.today()).adherenceRate).toBe(100);
    const kept = (await t.h.api(t.patient, 'GET', '/doses/today?days=3&from=2026-11-22')).json()
      .doses as Array<{ id: string; status: string }>;
    expect(kept.find((d) => d.id === first.id)?.status).toBe('TAKEN');
    await t.h.app.close();
  });

  it('drops a caregiver alert already sent for a dose that is then switched off', async () => {
    const t = await setup();
    await t.linkCarer();
    const old = await t.confirm(OLD);
    await t.tickAt('22T22:00');
    const inbox = async () =>
      alertsResponse.parse((await t.h.api(t.carer, 'GET', '/alerts')).json()).alerts;
    expect(await inbox()).toHaveLength(1);
    await t.switchTo(old, false);
    expect(await inbox()).toEqual([]);
    await t.h.app.close();
  });

  it('is not offered for a new pharmacy order', async () => {
    const t = await setup();
    const old = await t.confirm(OLD);
    await t.switchTo(old, false);
    const attachable = attachablePrescriptionsResponse.parse(
      (await t.h.api(t.patient, 'GET', '/orders/prescriptions')).json(),
    );
    expect(attachable.prescriptions).toMatchObject([{ id: old, active: false }]);
    await t.h.app.close();
  });

  it('is for whoever manages the profile', async () => {
    const t = await setup();
    const old = await t.confirm(OLD);

    // Not linked: looks like no such prescription.
    expect((await t.switchTo(old, false, t.carer)).statusCode).toBe(404);
    await t.linkCarer('VIEWER');
    expect((await t.switchTo(old, false, t.carer)).statusCode).toBe(403);
    const seen = await t.h.api(t.carer, 'GET', `/profiles/${t.self.id}/prescriptions`);
    expect(seen.statusCode).toBe(200);
    expect((await t.switchTo('pre_none', false)).statusCode).toBe(404);
    expect((await t.list())[0]?.active).toBe(true);

    // A member's own phone may look, never switch.
    expect(memberMayCall('GET', '/api/v1/profiles/:id/prescriptions')).toBe(true);
    expect(memberMayCall('PUT', '/api/v1/prescriptions/:id/active')).toBe(false);
    expect(pharmacyMayCall('PUT', '/api/v1/prescriptions/:id/active')).toBe(false);
    await t.h.app.close();
  });
});
