import { describe, expect, it, vi } from 'vitest';
import {
  accountSettings,
  confirmResponse,
  doctorSummaryResponse,
  drugSearchResponse,
  genericsResponse,
  insightsResponse,
  journalResponse,
  myPharmacyResponse,
  pharmaciesResponse,
  prescriptionSummary,
  prescriptionsResponse,
  reportDetail,
  reportListResponse,
  transcribeResponse,
  uploadAndParseResponse,
  voiceQueryResponse,
} from '@uposhom/shared';
import { createMemoryDomainStore } from '../src/domain/memory.js';
import { nextId, settle, OTHER, SUB } from './platform.js';
import { domainHarness } from './domain-harness.js';

// No OPENROUTER_API_KEY or GROQ_API_KEY in tests: C's functions answer with their built-in samples, so these tests
// check the server's side (access, storage, gating, shapes), not the model.
delete process.env['OPENROUTER_API_KEY'];
delete process.env['GROQ_API_KEY'];

/** A multipart/form-data body, as the app's FormData sends it (the file first, then fields). */
function multipart(
  parts: Array<{ name: string; value?: string; file?: { type: string; data: Buffer } }>,
) {
  const boundary = `----uposhom${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if (p.file) {
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${p.name}"; filename="upload"\r\nContent-Type: ${p.file.type}\r\n\r\n`,
        ),
        p.file.data,
        Buffer.from('\r\n'),
      );
    } else {
      chunks.push(
        Buffer.from(`Content-Disposition: form-data; name="${p.name}"\r\n\r\n${p.value}\r\n`),
      );
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

const IMAGE = { type: 'image/webp', data: Buffer.from('RIFF....WEBPVP8 fake image bytes') };
const AUDIO = { type: 'audio/m4a', data: Buffer.from('fake audio bytes') };

async function setup() {
  const store = createMemoryDomainStore();
  const h = await domainHarness({ store });
  const user = await h.addUser(SUB);
  const self = (await h.api(user, 'GET', '/circles')).json().profiles[0];
  const upload = async (
    url: string,
    field: string,
    file: typeof IMAGE,
    fields: Record<string, string> = {},
  ) => {
    const body = multipart([
      { name: field, file },
      ...Object.entries(fields).map(([name, value]) => ({ name, value })),
    ]);
    return h.api(user, 'POST', url, body.payload, body.headers);
  };
  return { h, store, user, self, upload };
}

describe('prescription scan', () => {
  it('reads the photo, saves a draft the confirm screen can confirm', async () => {
    const t = await setup();
    const res = await t.upload('/prescriptions/upload-and-parse', 'file', IMAGE, {
      profileId: t.self.id,
    });
    expect(res.statusCode).toBe(200);
    const body = uploadAndParseResponse.parse(res.json());
    expect(body.draftPrescriptionId).toMatch(/^pre_/);
    expect(body.extractedItems.length).toBeGreaterThan(0);

    const items = body.extractedItems.map((i) => ({
      brandName: i.brandName,
      dosageStrength: i.strength,
      form: i.form,
      parsedPattern: i.pattern,
      mealRelation: i.mealRelation,
      durationDays: i.durationDays,
      isCritical: false,
    }));
    const confirmed = await t.h.api(
      t.user,
      'POST',
      `/prescriptions/${body.draftPrescriptionId}/confirm`,
      {
        profileId: t.self.id,
        items,
      },
    );
    expect(confirmed.statusCode).toBe(201);
    expect(confirmed.json().prescriptionId).toBe(body.draftPrescriptionId);
    await t.h.app.close();
  });

  it('persists edited clinical notes, generates a bilingual summary, and serves GET /prescriptions/:id', async () => {
    const t = await setup();
    const scanRes = await t.upload('/prescriptions/upload-and-parse', 'file', IMAGE, {
      profileId: t.self.id,
    });
    expect(scanRes.statusCode).toBe(200);
    const scanned = uploadAndParseResponse.parse(scanRes.json());
    expect(scanned.clinicalNotes?.symptoms.length).toBeGreaterThan(0);

    const editedNotes = {
      doctorName: 'Dr. Mahmudul Hasan',
      specialty: 'Medicine',
      symptoms: ['High fever', 'Acidity'],
      diagnosis: 'Viral Fever',
      vitals: ['Temp 101 F', 'BP 120/80 mmHg'],
      investigations: ['CBC'],
      advice: ['Hydrate well', 'Rest 3 days'],
      followUp: 'After 5 days',
    };

    const items = scanned.extractedItems.map((i) => ({
      brandName: i.brandName,
      dosageStrength: i.strength,
      form: i.form,
      parsedPattern: i.pattern,
      mealRelation: i.mealRelation,
      durationDays: i.durationDays,
      isCritical: false,
    }));

    const confirmRes = await t.h.api(
      t.user,
      'POST',
      `/prescriptions/${scanned.draftPrescriptionId}/confirm`,
      {
        profileId: t.self.id,
        items,
        clinicalNotes: editedNotes,
      },
    );
    expect(confirmRes.statusCode).toBe(201);
    const confirmed = confirmResponse.parse(confirmRes.json());
    expect(confirmed.clinicalNotes).toEqual(editedNotes);
    expect(confirmed.summary?.overviewEn).toContain('Viral Fever');
    expect(confirmed.summary?.overviewBn).toContain('Viral Fever');
    expect(confirmed.summary?.medicineGuides).toHaveLength(items.length);

    // GET /prescriptions/:id returns the persisted summary & notes
    const detailRes = await t.h.api(
      t.user,
      'GET',
      `/prescriptions/${confirmed.prescriptionId}`,
    );
    expect(detailRes.statusCode).toBe(200);
    const detail = prescriptionSummary.parse(detailRes.json());
    expect(detail.id).toBe(confirmed.prescriptionId);
    expect(detail.clinicalNotes).toEqual(editedNotes);
    expect(detail.summary?.overviewEn).toContain('After 5 days');

    // GET /profiles/:id/prescriptions includes the summary & notes
    const listRes = await t.h.api(t.user, 'GET', `/profiles/${t.self.id}/prescriptions`);
    expect(listRes.statusCode).toBe(200);
    const list = prescriptionsResponse.parse(listRes.json());
    expect(list.prescriptions[0]?.summary?.overviewBn).toContain('Dr. Mahmudul Hasan');

    // Strangers cannot read another user's prescription summary
    const stranger = await t.h.addUser(OTHER, { msisdn: '8801711111112' });
    const denied = await t.h.api(
      stranger,
      'GET',
      `/prescriptions/${confirmed.prescriptionId}`,
    );
    expect(denied.statusCode).toBe(404);
    await t.h.app.close();
  });

  it('uses the own profile when none is sent, and refuses non-images, missing files and strangers', async () => {
    const t = await setup();
    expect((await t.upload('/prescriptions/upload-and-parse', 'file', IMAGE)).statusCode).toBe(200);
    const pdf = await t.upload('/prescriptions/upload-and-parse', 'file', {
      type: 'application/pdf',
      data: Buffer.from('x'),
    });
    expect(pdf.json().error).toEqual({ code: 'INVALID_INPUT', message: 'FILE_TYPE' });
    const noFile = await t.upload('/prescriptions/upload-and-parse', 'other', IMAGE);
    expect(noFile.json().error).toEqual({ code: 'INVALID_INPUT', message: 'FILE' });
    const json = await t.h.api(t.user, 'POST', '/prescriptions/upload-and-parse', { file: 'x' });
    expect(json.json().error.message).toBe('MULTIPART');

    const stranger = await t.h.addUser(OTHER, { msisdn: '8801711111111' });
    const body = multipart([
      { name: 'file', file: IMAGE },
      { name: 'profileId', value: t.self.id },
    ]);
    const res = await t.h.api(
      stranger,
      'POST',
      '/prescriptions/upload-and-parse',
      body.payload,
      body.headers,
    );
    expect(res.statusCode).toBe(404);
    await t.h.app.close();
  });

  it('a used-up scan quota answers 402 SCAN, as the app’s payment sheet expects', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.entitlements, 'useScan').mockResolvedValue({
      allowed: false,
      reason: 'QUOTA_EXCEEDED',
      payWith: { purpose: 'SCAN', amount: '5.00', currency: 'BDT' },
    });
    const res = await t.upload('/prescriptions/upload-and-parse', 'file', IMAGE);
    expect(res.statusCode).toBe(402);
    expect(res.json().error).toEqual({ code: 'PAYMENT_REQUIRED', message: 'SCAN' });
    await t.h.app.close();
  });
});

describe('report vault', () => {
  it('scans a report, lists it, opens it, and audits a caregiver reading it', async () => {
    const t = await setup();
    const res = await t.upload('/reports/upload-and-parse', 'file', IMAGE, {
      profileId: t.self.id,
    });
    expect(res.statusCode).toBe(200);
    const detail = reportDetail.parse(res.json());
    expect(detail.id).toMatch(/^rep_/);
    expect(detail.values.length).toBeGreaterThan(0);

    const list = reportListResponse.parse((await t.h.api(t.user, 'GET', '/reports')).json());
    expect(list.reports.map((r) => r.id)).toEqual([detail.id]);
    const opened = reportDetail.parse(
      (await t.h.api(t.user, 'GET', `/reports/${detail.id}`)).json(),
    );
    expect(opened.values).toEqual(detail.values);
    expect(await t.store.audit.listForActor(t.user.id)).toEqual([]); // the patient reading their own

    const carer = await t.h.addUser(OTHER, { msisdn: '8801711111111' });
    await t.store.profiles.addLink({
      id: nextId(),
      userId: carer.id,
      profileId: t.self.id,
      role: 'CAREGIVER',
      isSecondaryCaregiver: false,
      createdAt: t.h.clock.now,
    });
    expect((await t.h.api(carer, 'GET', `/reports/${detail.id}`)).statusCode).toBe(200);
    expect((await t.store.audit.listForActor(carer.id)).map((a) => a.action)).toEqual([
      'READ_REPORT',
    ]);

    const stranger = await t.h.addUser('tel:8801733333333', { msisdn: '8801733333333' });
    expect((await t.h.api(stranger, 'GET', `/reports/${detail.id}`)).statusCode).toBe(404);
    expect((await t.h.api(stranger, 'GET', `/reports?profileId=${t.self.id}`)).statusCode).toBe(
      404,
    );
    expect((await t.h.api(t.user, 'GET', '/reports/rep_none')).statusCode).toBe(404);
    await t.h.app.close();
  });
});

describe('symptom journal and doctor summary', () => {
  async function finishJournal(t: Awaited<ReturnType<typeof setup>>) {
    let res = journalResponse.parse(
      (
        await t.h.api(t.user, 'POST', '/symptoms/journal', {
          profileId: t.self.id,
          inputText: 'তিন দিন ধরে জ্বর আর মাথাব্যথা',
          channel: 'TEXT',
        })
      ).json(),
    );
    for (let i = 0; i < 10 && !res.doctorSummaryReady; i++) {
      res = journalResponse.parse(
        (
          await t.h.api(t.user, 'POST', '/symptoms/journal', {
            profileId: t.self.id,
            inputText: 'হ্যাঁ',
            channel: 'TEXT',
            sessionId: res.sessionId,
          })
        ).json(),
      );
    }
    return res;
  }

  it('a finished journal is kept, and its summary id is the stored log', async () => {
    const t = await setup();
    const res = await finishJournal(t);
    expect(res.doctorSummaryReady).toBe(true);
    expect(res.summary?.id).toMatch(/^sym_/);
    const logs = await t.store.symptoms.listForProfile(t.self.id, 10);
    expect(logs.map((l) => l.id)).toEqual([res.summary!.id]);
    // Every follow-up question and its answer is kept with the entry.
    const qa = (logs[0]?.data['summary'] as { qa?: { question: string; answer: string | null }[] })
      .qa;
    expect(qa?.length).toBeGreaterThan(0);
    expect(qa?.length).toBeLessThanOrEqual(10);
    expect(qa?.every((q) => q.question && q.answer === 'হ্যাঁ')).toBe(true);
    await t.h.app.close();
  });

  it('a finished journal says which doctor to see, from the last two weeks of entries', async () => {
    const t = await setup();
    const daysAgo = (n: number) => new Date(Date.parse('2026-11-22T10:00:00Z') - n * 86_400_000);
    const earlier = (id: string, n: number) =>
      t.store.symptoms.record({
        id,
        profileId: t.self.id,
        source: 'TEXT',
        data: { kind: 'SUMMARY', slots: {}, summary: { symptoms: 'জ্বর' } },
        redFlag: false,
        loggedAt: daysAgo(n),
      });
    await earlier('sym_old3', 3);
    await earlier('sym_old6', 6);
    await earlier('sym_old20', 20); // outside the two weeks

    const res = await finishJournal(t);
    expect(res.summary?.care).toMatchObject({
      department: 'MEDICINE',
      // Fever on three separate days in two weeks: see a doctor, whatever the model says.
      urgency: 'ROUTINE',
      symptomDays: 3,
      windowDays: 14,
    });
    // Kept with the entry, but the doctor's summary leaves it out.
    const kept = (await t.store.symptoms.findById(res.summary!.id!))!.data['summary'];
    expect((kept as { care?: unknown }).care).toBeDefined();
    await t.h.app.close();
  });

  it('a red flag answers at once with 999 and is kept as a red-flag log', async () => {
    const t = await setup();
    const res = journalResponse.parse(
      (
        await t.h.api(t.user, 'POST', '/symptoms/journal', {
          profileId: t.self.id,
          inputText: 'হঠাৎ তীব্র শ্বাসকষ্ট হচ্ছে',
          channel: 'TEXT',
        })
      ).json(),
    );
    expect(res.isRedFlag).toBe(true);
    expect(res.alertMessage).toContain('৯৯৯');
    expect((await t.store.symptoms.listForProfile(t.self.id, 10))[0]?.redFlag).toBe(true);
    await t.h.app.close();
  });

  it('the doctor summary uses the journal and the confirmed medicines, and is paid for on Free', async () => {
    const t = await setup();
    const journal = await finishJournal(t);
    await t.h.prescribe(t.user, {
      profileId: t.self.id,
      items: [
        {
          brandName: 'Napa',
          dosageStrength: '500mg',
          form: 'Tablet',
          parsedPattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 5,
          isCritical: false,
        },
      ],
    });

    const gate = vi.spyOn(t.h.app.services.entitlements, 'useFeature');
    gate.mockResolvedValueOnce({
      allowed: false,
      reason: 'QUOTA_EXCEEDED',
      payWith: { purpose: 'DOCTOR_SUMMARY', amount: '10.00', currency: 'BDT' },
    });
    const refused = await t.h.api(t.user, 'POST', '/summaries/doctor', { profileId: t.self.id });
    expect(refused.statusCode).toBe(402);
    expect(refused.json().error).toEqual({ code: 'PAYMENT_REQUIRED', message: 'DOCTOR_SUMMARY' });

    gate.mockResolvedValue({ allowed: true, via: 'CREDIT' });
    const res = doctorSummaryResponse.parse(
      (await t.h.api(t.user, 'POST', '/summaries/doctor', { profileId: t.self.id })).json(),
    );
    expect(res.summary.id).toBe(journal.summary!.id);
    expect(res.summary.currentMedicines).toEqual(['Napa 500mg']);
    expect(res.summary.recentPrescriptions).toEqual(['Napa 500mg (২২ নভেম্বর)']);
    expect(res.summary.qa).toEqual(journal.summary!.qa);
    // Which doctor to see is for the person, not for the doctor reading the summary.
    expect(journal.summary!.care).toBeDefined();
    expect(res.summary.care).toBeUndefined();

    const other = await t.h.api(t.user, 'POST', '/summaries/doctor', {
      profileId: t.self.id,
      summaryId: 'sym_none',
    });
    expect(other.statusCode).toBe(404);
    await t.h.app.close();
  });

  it('one payment per summary: reopening it is free, a new journal needs a new one', async () => {
    const t = await setup();
    const journal = await finishJournal(t);
    const open = (summaryId?: string) =>
      t.h.api(t.user, 'POST', '/summaries/doctor', {
        profileId: t.self.id,
        ...(summaryId ? { summaryId } : {}),
      });

    expect((await open()).statusCode).toBe(402);
    // A settled ৳5 charge grants one credit (real entitlement service, no mocks).
    await t.h.stores.entitlements.grant(
      { userId: t.user.id, feature: 'DOCTOR_SUMMARY', quantity: 1, chargeId: 'chg-test-1' },
      t.h.clock.now,
    );
    const paid = await open();
    expect(paid.statusCode).toBe(200);
    expect(paid.json().summary.id).toBe(journal.summary!.id);
    expect(await t.h.stores.entitlements.available(t.user.id, 'DOCTOR_SUMMARY')).toBe(0);

    // The screen reloads, or the person comes back to share the PDF: no second payment.
    for (const again of [await open(), await open(journal.summary!.id)]) {
      expect(again.statusCode).toBe(200);
      expect(again.json().summary.id).toBe(journal.summary!.id);
    }

    // A new journal entry is a new summary: that one is paid for again.
    const next = await finishJournal(t);
    expect(next.summary!.id).not.toBe(journal.summary!.id);
    expect((await open(next.summary!.id)).statusCode).toBe(402);
    await t.h.app.close();
  });

  it('names the medicines each symptom was recorded under, kept through a later change', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.entitlements, 'useFeature').mockResolvedValue({
      allowed: true,
      via: 'PREMIUM',
    });
    const confirm = async (brandName: string) =>
      (
        await t.h.prescribe(t.user, {
          profileId: t.self.id,
          items: [
            {
              brandName,
              dosageStrength: '500mg',
              form: 'Tablet',
              parsedPattern: '1+0+1',
              mealRelation: 'PC',
              durationDays: 10,
              isCritical: false,
            },
          ],
        })
      ).json().prescriptionId as string;
    const at = (local: string) => (t.h.clock.now = new Date(`2026-11-${local}:00+06:00`));

    const old = await confirm('Napa');
    at('22T21:35');
    const [dose] = (await t.h.api(t.user, 'GET', '/doses/today')).json().doses;
    await t.h.api(t.user, 'POST', `/doses/${dose.id}/action`, { action: 'TAKEN' });
    at('22T23:00');
    const first = await finishJournal(t);

    // The doctor changes the medicine the next day; a new symptom follows.
    at('23T10:00');
    await t.h.api(t.user, 'PUT', `/prescriptions/${old}/active`, { active: false });
    await confirm('Losartan');
    at('23T12:00');
    await finishJournal(t);

    const res = doctorSummaryResponse.parse((await period(t, 7)).json());
    expect(res.summary.entries!.map((e) => e.medicines!.map((m) => m.name))).toEqual([
      ['Napa 500mg'],
      ['Losartan 500mg'],
    ]);
    expect(res.summary.entries![0]!.medicines![0]).toMatchObject({
      pattern: '1+0+1',
      since: '2026-11-22',
      lastDose: {
        dueAt: '2026-11-22T21:30:00+06:00',
        status: 'TAKEN',
        takenAt: '2026-11-22T21:35:00+06:00',
      },
    });

    const one = doctorSummaryResponse.parse(
      (
        await t.h.api(t.user, 'POST', '/summaries/doctor', {
          profileId: t.self.id,
          summaryId: first.summary!.id,
        })
      ).json(),
    );
    expect(one.summary.loggedAt).toBe('2026-11-22T23:00:00+06:00');
    expect(one.summary.medicinesThen!.map((m) => m.name)).toEqual(['Napa 500mg']);
    expect(one.summary.currentMedicines).toEqual(['Losartan 500mg']);
    await t.h.app.close();
  });

  it('works out the medicines of an entry that was saved without them', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.entitlements, 'useFeature').mockResolvedValue({
      allowed: true,
      via: 'PREMIUM',
    });
    await logEntry(t, 2, 'জ্বর');
    const res = doctorSummaryResponse.parse((await period(t, 7)).json());
    expect(res.summary.entries![0]!.medicines).toEqual([]);
    await t.h.app.close();
  });

  it('with no journal yet the summary says so instead of failing', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.entitlements, 'useFeature').mockResolvedValue({
      allowed: true,
      via: 'PREMIUM',
    });
    const res = doctorSummaryResponse.parse(
      (await t.h.api(t.user, 'POST', '/summaries/doctor', { profileId: t.self.id })).json(),
    );
    expect(res.summary.symptoms).toBe('কোনো সাম্প্রতিক লক্ষণ নেই');
    await t.h.app.close();
  });

  /** A journal entry logged `hoursAgo` before the harness clock (16:00 in Dhaka on 22 November). */
  async function logEntry(
    t: Awaited<ReturnType<typeof setup>>,
    hoursAgo: number,
    symptoms: string,
    extra: Record<string, string> = {},
  ) {
    await t.store.symptoms.record({
      id: `sym_${symptoms}_${hoursAgo}`,
      profileId: t.self.id,
      source: 'TEXT',
      data: { kind: 'SUMMARY', slots: {}, summary: { symptoms, ...extra } },
      redFlag: false,
      loggedAt: new Date(t.h.clock.now.getTime() - hoursAgo * 3_600_000),
    });
  }
  const period = (t: Awaited<ReturnType<typeof setup>>, days: number) =>
    t.h.api(t.user, 'POST', '/summaries/doctor', { profileId: t.self.id, days });

  it('a 7-day summary puts every entry of the week in one summary, oldest first', async () => {
    const t = await setup();
    await logEntry(t, 2, 'জ্বর', { severity: 'মাঝারি' }); // this afternoon
    await logEntry(t, 8, 'মাথা ব্যথা', { duration: 'দুই দিন' }); // this morning
    await logEntry(t, 3 * 24, 'মাথা ব্যথা'); // three days ago
    await logEntry(t, 7 * 24, 'কাশি'); // a week ago: outside the last 7 days
    await t.store.symptoms.record({
      id: 'sym_flag',
      profileId: t.self.id,
      source: 'TEXT',
      data: { kind: 'RED_FLAG', slots: { chiefComplaint: 'বুকে ব্যথা' } },
      redFlag: true,
      loggedAt: new Date(t.h.clock.now.getTime() - 24 * 3_600_000),
    });
    // An unfinished journal is not an entry.
    await t.store.symptoms.record({
      id: 'sym_partial',
      profileId: t.self.id,
      source: 'TEXT',
      data: { kind: 'PARTIAL', slots: { chiefComplaint: 'পেট ব্যথা' } },
      redFlag: false,
      loggedAt: new Date(t.h.clock.now.getTime() - 3_600_000),
    });
    vi.spyOn(t.h.app.services.entitlements, 'useFeature').mockResolvedValue({
      allowed: true,
      via: 'PREMIUM',
    });

    const res = await period(t, 7);
    expect(res.statusCode).toBe(200);
    const { summary } = doctorSummaryResponse.parse(res.json());
    expect(summary.period).toEqual({ from: '2026-11-16', to: '2026-11-22', days: 7 });
    expect(summary.entries!.map((e) => [e.symptoms, e.redFlag])).toEqual([
      ['মাথা ব্যথা', false],
      ['বুকে ব্যথা', true],
      ['মাথা ব্যথা', false],
      ['জ্বর', false],
    ]);
    expect(summary.entries![2]).toMatchObject({
      duration: 'দুই দিন',
      loggedAt: '2026-11-22T08:00:00+06:00',
    });
    expect(summary.entries![3]).toMatchObject({ severity: 'মাঝারি' });
    expect(summary.symptoms).toBe('মাথা ব্যথা, বুকে ব্যথা, জ্বর');

    const month = doctorSummaryResponse.parse((await period(t, 30)).json()).summary;
    expect(month.entries!.map((e) => e.symptoms)).toContain('কাশি');
    expect(month.period).toMatchObject({ from: '2026-10-24', days: 30 });

    expect((await period(t, 14)).statusCode).toBe(400);
    await t.h.app.close();
  });

  it('a period summary is paid once a day, and an empty period is not charged', async () => {
    const t = await setup();
    const empty = await period(t, 7);
    expect(empty.statusCode).toBe(200);
    expect(empty.json().summary.entries).toEqual([]);

    await logEntry(t, 2, 'জ্বর');
    expect((await period(t, 7)).statusCode).toBe(402);
    await t.h.stores.entitlements.grant(
      { userId: t.user.id, feature: 'DOCTOR_SUMMARY', quantity: 1, chargeId: 'chg-week-1' },
      t.h.clock.now,
    );
    expect((await period(t, 7)).statusCode).toBe(200);
    // Reopened to share the PDF, even after one more entry the same day: no second payment.
    await logEntry(t, 1, 'কাশি');
    const again = await period(t, 7);
    expect(again.statusCode).toBe(200);
    expect(again.json().summary.entries).toHaveLength(2);
    // The month is a different summary.
    expect((await period(t, 30)).statusCode).toBe(402);
    await t.h.app.close();
  });
});

describe('voice', () => {
  it('transcribes a recording and answers from this profile’s own doses, traced', async () => {
    const t = await setup();
    const tr = await t.upload('/voice/transcribe', 'audio', AUDIO);
    expect(transcribeResponse.parse(tr.json()).transcript.length).toBeGreaterThan(0);
    const notAudio = await t.upload('/voice/transcribe', 'audio', IMAGE);
    expect(notAudio.json().error.message).toBe('FILE_TYPE');

    await t.h.prescribe(t.user, {
      profileId: t.self.id,
      items: [
        {
          brandName: 'Seclo',
          dosageStrength: '20mg',
          form: 'Capsule',
          parsedPattern: '0+0+1',
          mealRelation: 'NONE',
          durationDays: 3,
          isCritical: false,
        },
      ],
    });
    const res = await t.h.api(t.user, 'POST', '/voice/query', {
      profileId: t.self.id,
      text: 'আমার পরের ওষুধ কখন?',
    });
    expect(res.statusCode).toBe(200);
    expect(voiceQueryResponse.parse(res.json()).answerText.length).toBeGreaterThan(0);
    expect((await t.store.traces.list(5)).length).toBeGreaterThan(0);

    const stranger = await t.h.addUser(OTHER, { msisdn: '8801711111111' });
    expect(
      (await t.h.api(stranger, 'POST', '/voice/query', { profileId: t.self.id, text: 'x' }))
        .statusCode,
    ).toBe(404);
    expect(
      (await t.h.api(t.user, 'POST', '/voice/query', { profileId: t.self.id, text: '  ' }))
        .statusCode,
    ).toBe(400);
    await t.h.app.close();
  });

  it('answers the app’s suggested questions from the schedule, in the app’s language', async () => {
    const t = await setup();
    await t.h.prescribe(t.user, {
      profileId: t.self.id,
      items: [
        {
          brandName: 'Seclo',
          dosageStrength: '20mg',
          form: 'Capsule',
          parsedPattern: '0+0+1',
          mealRelation: 'PC',
          durationDays: 1,
          isCritical: false,
        },
      ],
    });
    const ask = async (text: string, lang: string) =>
      voiceQueryResponse.parse(
        (
          await t.h.api(
            t.user,
            'POST',
            '/voice/query',
            { profileId: t.self.id, text },
            { 'accept-language': lang },
          )
        ).json(),
      ).answerText;

    const left = await ask('আজ কোন ওষুধ বাকি?', 'bn');
    expect(left).toMatch(
      /^আজ আর ১টি ওষুধ বাকি আছে:\n১\. Seclo 20mg, রাত [০-৯]{2}:[০-৯]{2}, খাবার পর$/,
    );
    expect(await ask('Which medicines are left today?', 'en-US,en;q=0.9')).toMatch(
      /^1 more medicine left today:\n1\. Seclo 20mg, \d{1,2}:\d{2} PM, after food$/,
    );

    // Twenty minutes late and not yet answered, the dose is still the next one.
    const [dose] = await t.store.doses.listForProfile(
      t.self.id,
      t.h.clock.now,
      new Date(t.h.clock.now.getTime() + 86_400_000),
    );
    t.h.clock.now = new Date(dose!.dueAt.getTime() + 20 * 60_000);
    expect(await ask('When is my next medicine?', 'en')).toMatch(
      /^Your next medicine: Seclo 20mg, \d{1,2}:\d{2} PM, after food\.$/,
    );
    await t.h.app.close();
  });
});

describe('insights', () => {
  it('answers in the app’s shape; patterns are locked on Free and open on Premium', async () => {
    const t = await setup();
    const free = insightsResponse.parse(
      (await t.h.api(t.user, 'GET', `/insights/${t.self.id}`)).json(),
    );
    expect(free.patterns).toEqual([]);
    vi.spyOn(t.h.app.services.subscriptions, 'isPremium').mockResolvedValue(true);
    const premium = insightsResponse.parse(
      (await t.h.api(t.user, 'GET', `/insights/${t.self.id}`)).json(),
    );
    expect(premium.patternsLocked).not.toBe(true);
    expect((await t.h.api(t.user, 'GET', '/insights/prf_none')).statusCode).toBe(404);
    await t.h.app.close();
  });

  it('a real profile sees only its own history, never the demo data', async () => {
    const t = await setup();
    vi.spyOn(t.h.app.services.subscriptions, 'isPremium').mockResolvedValue(true);
    const before = insightsResponse.parse(
      (await t.h.api(t.user, 'GET', `/insights/${t.self.id}`)).json(),
    );
    expect(before.timeline).toEqual([]);
    expect(before.patterns).toEqual([]);

    await t.h.prescribe(t.user, {
      profileId: t.self.id,
      items: [
        {
          brandName: 'Seclo',
          dosageStrength: '20mg',
          form: 'Capsule',
          parsedPattern: '0+0+1',
          mealRelation: 'NONE',
          durationDays: 3,
          isCritical: false,
        },
      ],
    });
    const after = insightsResponse.parse(
      (await t.h.api(t.user, 'GET', `/insights/${t.self.id}`)).json(),
    );
    expect(after.timeline).toHaveLength(1);
    expect(after.timeline[0]).toMatchObject({ kind: 'PRESCRIPTION', scanned: true });
    expect(after.timeline[0]!.title).toContain('Seclo');
    await t.h.app.close();
  });

  it('does not call medicines typed in by hand a scanned prescription', async () => {
    const t = await setup();
    const typed = await t.h.api(t.user, 'POST', '/prescriptions/new/confirm', {
      profileId: t.self.id,
      items: [
        {
          brandName: 'Napa',
          dosageStrength: '500mg',
          form: 'Tablet',
          parsedPattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 3,
          isCritical: false,
        },
      ],
    });
    expect(typed.statusCode, typed.body).toBe(201);
    const { timeline } = insightsResponse.parse(
      (await t.h.api(t.user, 'GET', `/insights/${t.self.id}`)).json(),
    );
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).not.toHaveProperty('scanned');
    await t.h.app.close();
  });
});

describe('generic medicine finder', () => {
  it('searches the DGDA catalogue in Latin and Bangla, and finds alternatives', async () => {
    const t = await setup();
    const latin = drugSearchResponse.parse(
      (await t.h.api(t.user, 'GET', '/drugs/search?q=napa')).json(),
    );
    expect(latin.results.some((d) => d.nameEn === 'Napa')).toBe(true);
    const bangla = drugSearchResponse.parse(
      (await t.h.api(t.user, 'GET', `/drugs/search?q=${encodeURIComponent('নাপা')}`)).json(),
    );
    expect(bangla.results.length).toBeGreaterThan(0);
    expect((await t.h.api(t.user, 'GET', '/drugs/search?q=')).json()).toEqual({ results: [] });

    // The catalogue lists some medicines twice (Anol 50mg Tablet): each is offered once. The same
    // name in another form (Napa Tablet, Napa Suppository) is a different medicine and stays.
    for (const q of ['anol', 'aminophylline', 'napa']) {
      const { results } = drugSearchResponse.parse(
        (await t.h.api(t.user, 'GET', `/drugs/search?q=${q}`)).json(),
      );
      const keys = results.map((d) => `${d.nameEn}|${d.strength}|${d.form}`.toLowerCase());
      expect(new Set(keys).size, q).toBe(keys.length);
    }
    const napa500 = latin.results.filter((d) => d.nameEn === 'Napa' && d.strength === '500mg');
    expect(new Set(napa500.map((d) => d.form)).size).toBe(napa500.length);

    const alt = genericsResponse.parse(
      (await t.h.api(t.user, 'GET', '/drugs/generics?brand=Napa')).json(),
    );
    expect(alt.original.generic).toBe('Paracetamol');
    expect((await t.h.api(t.user, 'GET', '/drugs/generics?brand=zzzz-nothing')).statusCode).toBe(
      404,
    );
    await t.h.app.close();
  });
});

describe('pharmacies', () => {
  it('a Pharmacy account fills in its store and stock; customers find it with that stock', async () => {
    const t = await setup();
    const owner = await t.h.addUser('tel:8801744444444', {
      msisdn: '8801744444444',
      accountType: 'PHARMACY',
    });

    const empty = myPharmacyResponse.parse((await t.h.api(owner, 'GET', '/pharmacies/me')).json());
    expect(empty).toMatchObject({ profile: { name: '', isPartner: false }, stock: [] });

    const put = await t.h.api(owner, 'PUT', '/pharmacies/me/profile', {
      name: 'Shanti Pharmacy',
      address: 'Road 2, Mirpur 10, Dhaka',
      phone: '01744444444',
      openingHours: '9am - 11pm',
      lat: 23.8069,
      lng: 90.3687,
    });
    expect(put.json()).toEqual({ success: true });
    expect(
      (
        await t.h.api(owner, 'PUT', '/pharmacies/me/stock/dgda-napa-500', { status: 'IN_STOCK' })
      ).json(),
    ).toEqual({ success: true });
    expect(
      (await t.h.api(owner, 'PUT', '/pharmacies/me/stock/not-a-drug', { status: 'IN_STOCK' }))
        .statusCode,
    ).toBe(404);

    const mine = myPharmacyResponse.parse((await t.h.api(owner, 'GET', '/pharmacies/me')).json());
    expect(mine.profile.name).toBe('Shanti Pharmacy');
    expect(mine.stock).toEqual([
      expect.objectContaining({ drugId: 'dgda-napa-500', nameEn: 'Napa', status: 'IN_STOCK' }),
    ]);

    const found = pharmaciesResponse.parse(
      (
        await t.h.api(t.user, 'GET', '/pharmacies?lat=23.807&lng=90.369&drugId=dgda-napa-500')
      ).json(),
    );
    // Only real stores are listed (no seeded demo pharmacies), with the owner's stock.
    expect(found.pharmacies).toEqual([
      expect.objectContaining({
        name: 'Shanti Pharmacy',
        stockStatus: 'IN_STOCK',
        phone: '01744444444',
        isPartner: false,
      }),
    ]);

    // A search for a medicine leaves out stores that do not have it.
    const other = await t.h.api(
      t.user,
      'GET',
      '/pharmacies?lat=23.807&lng=90.369&drugId=dgda-napa-extend',
    );
    expect(pharmaciesResponse.parse(other.json()).pharmacies).toEqual([]);

    // Only Pharmacy accounts have a store.
    expect((await t.h.api(t.user, 'GET', '/pharmacies/me')).statusCode).toBe(403);
    await t.h.app.close();
  });

  it('a store is a partner only while its plan is active, and leaves search with its owner', async () => {
    const t = await setup();
    const owner = await t.h.addUser('tel:8801755555555', {
      msisdn: '8801755555555',
      accountType: 'PHARMACY',
    });
    const premium = vi.spyOn(t.h.app.services.subscriptions, 'isPremium').mockResolvedValue(true);
    await t.h.api(owner, 'PUT', '/pharmacies/me/profile', {
      name: 'Nirapod Pharmacy',
      address: 'Road 5, Mirpur 10, Dhaka',
      phone: '01755555555',
      openingHours: '',
      lat: 23.8069,
      lng: 90.3687,
    });
    const search = async () =>
      pharmaciesResponse
        .parse((await t.h.api(t.user, 'GET', '/pharmacies?lat=23.807&lng=90.369')).json())
        .pharmacies.find((p) => p.name === 'Nirapod Pharmacy');

    expect(await search()).toMatchObject({ isPartner: true });

    // The plan lapses. The owner never opens the app again, yet the badge goes at once.
    premium.mockResolvedValue(false);
    expect(await search()).toMatchObject({ isPartner: false });

    // The owner deletes their account: the store and its number are no longer listed.
    await t.store.eraseUser(owner.id);
    expect(await search()).toBeUndefined();
    await t.h.app.close();
  });

  it('a Pharmacy account cannot call the family routes', async () => {
    const t = await setup();
    const owner = await t.h.addUser('tel:8801766666666', {
      msisdn: '8801766666666',
      accountType: 'PHARMACY',
    });
    for (const [method, url] of [
      ['GET', '/circles'],
      ['GET', '/doses/today'],
      ['GET', '/reports'],
      ['GET', '/alerts'],
    ] as const) {
      expect((await t.h.api(owner, method, url)).statusCode).toBe(403);
    }
    expect((await t.h.api(owner, 'GET', '/pharmacies/me')).statusCode).toBe(200);
    expect((await t.h.api(owner, 'GET', '/drugs/search?q=napa')).statusCode).toBe(200);
    await t.h.app.close();
  });

  it('finds stores by area, and lists no demo pharmacies when there are none', async () => {
    const t = await setup();
    const area = async (name: string) =>
      pharmaciesResponse.parse(
        (await t.h.api(t.user, 'GET', `/pharmacies?area=${encodeURIComponent(name)}`)).json(),
      ).pharmacies;
    expect(await area('Dhanmondi')).toEqual([]);
    expect(
      pharmaciesResponse.parse((await t.h.api(t.user, 'GET', '/pharmacies')).json()).pharmacies,
    ).toEqual([]);

    const owner = await t.h.addUser('tel:8801777777777', {
      msisdn: '8801777777777',
      accountType: 'PHARMACY',
    });
    // No location pin: found by area only, without a distance.
    await t.h.api(owner, 'PUT', '/pharmacies/me/profile', {
      name: 'Dhanmondi Drug House',
      address: 'Road 27, Dhanmondi, Dhaka',
      phone: '01777777777',
      openingHours: '',
    });
    expect(await area('Dhanmondi')).toEqual([
      expect.objectContaining({ name: 'Dhanmondi Drug House', distanceKm: null }),
    ]);
    await t.h.app.close();
  });

  it('normalizes Bangla digits in store phone numbers to Latin digits', async () => {
    const t = await setup();
    const owner = await t.h.addUser('tel:8801788888888', {
      msisdn: '8801788888888',
      accountType: 'PHARMACY',
    });
    const put = await t.h.api(owner, 'PUT', '/pharmacies/me/profile', {
      name: 'Bangla Digit Pharmacy',
      address: 'Mirpur 10',
      phone: '০১৭৮৮৮৮৮৮৮৮',
      openingHours: '9am - 11pm',
    });
    expect(put.statusCode).toBe(200);
    const me = myPharmacyResponse.parse((await t.h.api(owner, 'GET', '/pharmacies/me')).json());
    expect(me.profile.phone).toBe('01788888888');
    // Also verify URL-encoded non-ASCII drug IDs in stock updates succeed end-to-end.
    const nonAsciiId = 'dgda-min痛-10';
    const stockRes = await t.h.api(
      owner,
      'PUT',
      `/pharmacies/me/stock/${encodeURIComponent(nonAsciiId)}`,
      { status: 'IN_STOCK' },
    );
    expect(stockRes.statusCode).toBe(200);
    const updated = myPharmacyResponse.parse(
      (await t.h.api(owner, 'GET', '/pharmacies/me')).json(),
    );
    expect(updated.stock).toContainEqual(
      expect.objectContaining({ drugId: nonAsciiId, status: 'IN_STOCK' }),
    );
    await t.h.app.close();
  });

  it('finds pharmacies in cities outside Dhaka (e.g. Chattogram) while falling back to Dhaka for abroad emulators', async () => {
    const t = await setup();
    const ctgOwner = await t.h.addUser('tel:8801799990001', {
      msisdn: '8801799990001',
      accountType: 'PHARMACY',
    });
    const dhakaOwner = await t.h.addUser('tel:8801799990002', {
      msisdn: '8801799990002',
      accountType: 'PHARMACY',
    });
    // Chattogram (GEC Circle: ~215 km from Dhaka)
    await t.h.api(ctgOwner, 'PUT', '/pharmacies/me/profile', {
      name: 'Chattogram Pharma',
      address: 'GEC Circle, Chattogram',
      phone: '01799990001',
      openingHours: '9am - 11pm',
      lat: 22.3591,
      lng: 91.8215,
    });
    // Central Dhaka
    await t.h.api(dhakaOwner, 'PUT', '/pharmacies/me/profile', {
      name: 'Dhaka Central Pharma',
      address: 'Gulshan, Dhaka',
      phone: '01799990002',
      openingHours: '9am - 11pm',
      lat: 23.8103,
      lng: 90.4125,
    });

    const ctg = pharmaciesResponse.parse(
      (await t.h.api(t.user, 'GET', '/pharmacies?lat=22.36&lng=91.82&radiusKm=5')).json(),
    );
    expect(ctg.pharmacies.map((p) => p.name)).toEqual(['Chattogram Pharma']);

    // Abroad emulator (Mountain View, CA) still falls back to central Dhaka
    const abroad = pharmaciesResponse.parse(
      (await t.h.api(t.user, 'GET', '/pharmacies?lat=37.422&lng=-122.084&radiusKm=5')).json(),
    );
    expect(abroad.pharmacies.map((p) => p.name)).toEqual(['Dhaka Central Pharma']);

    await t.h.app.close();
  });
});

describe('account settings', () => {
  it('defaults, partial updates, and the reminder SMS follows them', async () => {
    const t = await setup();
    expect(
      accountSettings.parse((await t.h.api(t.user, 'GET', '/account/settings')).json()),
    ).toEqual({
      discreetSms: false,
      smsReminders: true,
    });
    expect(
      (await t.h.api(t.user, 'PUT', '/account/settings', { discreetSms: true })).json(),
    ).toEqual({
      discreetSms: true,
      smsReminders: true,
    });
    expect(
      (await t.h.api(t.user, 'PUT', '/account/settings', { discreetSms: 'yes' })).statusCode,
    ).toBe(400);

    await t.h.prescribe(t.user, {
      profileId: t.self.id,
      items: [
        {
          brandName: 'Napa',
          dosageStrength: '500mg',
          form: 'Tablet',
          parsedPattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 3,
          isCritical: false,
        },
      ],
    });
    t.h.clock.now = new Date('2026-11-22T21:30:00+06:00');
    await t.h.app.ladder.tick();
    await settle(t.h);
    const [, text] = t.h.applink.sendSms.mock.calls[0] as unknown as [string, string];
    expect(text).toBe('উপশম: ওষুধ খাওয়ার সময় (২১:৩০)। খেলে UPOSHOM 1, পরে UPOSHOM 2, বাদ UPOSHOM 3');

    await t.h.api(t.user, 'PUT', '/account/settings', { smsReminders: false });
    t.h.clock.now = new Date('2026-11-23T08:30:00+06:00');
    await t.h.app.ladder.tick();
    await settle(t.h);
    expect(t.h.applink.sendSms).toHaveBeenCalledTimes(1);
    await t.h.app.close();
  });
});

describe('AI unavailability logging', () => {
  it('logs the upstream failure and returns 503 AI_UNAVAILABLE when STT fails', async () => {
    const t = await setup();
    const warn = vi.spyOn(t.h.app.log, 'warn');
    process.env['OPENROUTER_API_KEY'] = 'sk-or-test-key';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('upstream connection reset'));
    try {
      const res = await t.upload('/voice/transcribe', 'audio', AUDIO);
      expect(res.statusCode).toBe(503);
      expect(res.json().error).toEqual({ code: 'AI_UNAVAILABLE' });
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({ op: 'transcribe' }),
        'ai call failed',
      );
    } finally {
      delete process.env['OPENROUTER_API_KEY'];
      fetchSpy.mockRestore();
      await t.h.app.close();
    }
  });
});
