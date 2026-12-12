import { describe, expect, it } from 'vitest';
import {
  attachablePrescriptionsResponse,
  confirmResponse,
  prescriptionSummary,
  prescriptionsResponse,
  todayDosesResponse,
} from '@uposhom/shared';
import { mockRequest } from './server';

const call = async (
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  query: Record<string, string> = {},
) => {
  const res = await mockRequest({ method, path, query, body, token });
  return { status: res.status, json: res.json as Record<string, unknown> };
};

describe('mock prescriptions', () => {
  it('switching one off takes its coming doses away, and on brings them back', async () => {
    const login = await call('POST', '/auth/login', null, {
      email: 'demo@uposhom.app',
      password: 'demo1234',
    });
    const token = login.json.token as string;
    const circle = await call('GET', '/circles', token);
    const profiles = circle.json.profiles as { id: string; relationship: string }[];
    const father = profiles.find((p) => p.relationship === 'FATHER')!.id;

    const list = async () =>
      prescriptionsResponse.parse(
        (await call('GET', `/profiles/${father}/prescriptions`, token)).json,
      ).prescriptions;
    const coming = async () =>
      todayDosesResponse
        .parse(
          (await call('GET', '/doses/today', token, undefined, { profileId: father, days: '14' }))
            .json,
        )
        .doses.filter((d) => new Date(d.dueAt).getTime() > Date.now());

    const [newest] = await list();
    expect(newest).toMatchObject({ active: true });
    const before = await coming();
    expect(before.some((d) => d.medicine.startsWith('Metformin'))).toBe(true);

    expect(
      (await call('PUT', `/prescriptions/${newest!.id}/active`, token, { active: false })).status,
    ).toBe(200);
    expect((await list())[0]).toMatchObject({ id: newest!.id, active: false });
    const without = await coming();
    expect(without.some((d) => d.medicine.startsWith('Metformin'))).toBe(false);
    expect(without.some((d) => d.medicine.startsWith('Amlodipine'))).toBe(true);
    const attachable = attachablePrescriptionsResponse.parse(
      (await call('GET', '/orders/prescriptions', token)).json,
    ).prescriptions;
    expect(attachable.find((p) => p.id === newest!.id)?.active).toBe(false);

    await call('PUT', `/prescriptions/${newest!.id}/active`, token, { active: true });
    expect((await coming()).map((d) => d.id)).toEqual(before.map((d) => d.id));
  });

  it('saves edited clinical notes and returns a bilingual prescription summary on confirm and detail fetch', async () => {
    const login = await call('POST', '/auth/login', null, {
      email: 'demo@uposhom.app',
      password: 'demo1234',
    });
    const token = login.json.token as string;
    const circle = await call('GET', '/circles', token);
    const profiles = circle.json.profiles as { id: string; relationship: string }[];
    const selfId = profiles.find((p) => p.relationship === 'SELF')!.id;

    const clinicalNotes = {
      doctorName: 'Dr. Farhana Akter',
      symptoms: ['Headache', 'Fever'],
      diagnosis: 'Viral Fever',
      vitals: ['Temp 100.8 F'],
      investigations: ['CBC'],
      advice: ['Drink fluids'],
      followUp: 'After 5 days',
    };

    const confirmRes = await call('POST', '/prescriptions/pre_draft_1/confirm', token, {
      profileId: selfId,
      items: [
        {
          brandName: 'Napa Extra',
          dosageStrength: '500mg',
          form: 'Tablet',
          parsedPattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 5,
          isCritical: false,
        },
      ],
      clinicalNotes,
    });
    expect(confirmRes.status).toBe(201);
    const confirmed = confirmResponse.parse(confirmRes.json);
    expect(confirmed.clinicalNotes).toEqual(clinicalNotes);
    expect(confirmed.summary?.overviewEn).toContain('Viral Fever');
    expect(confirmed.summary?.overviewBn).toContain('Viral Fever');

    const detailRes = await call('GET', `/prescriptions/${confirmed.prescriptionId}`, token);
    expect(detailRes.status).toBe(200);
    const detail = prescriptionSummary.parse(detailRes.json);
    expect(detail.id).toBe(confirmed.prescriptionId);
    expect(detail.clinicalNotes).toEqual(clinicalNotes);
    expect(detail.summary?.medicineGuides).toHaveLength(1);
    expect(detail.summary?.overviewEn).toContain('After 5 days');
  });
});
