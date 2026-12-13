import { describe, expect, it } from 'vitest';
import type { ConfirmItem, PrescriptionClinicalNotes } from '@uposhom/shared';
import {
  buildDeterministicPrescriptionSummary,
  buildMedicineGuides,
  extractAllowedSummaryNumbers,
  generatePrescriptionSummary,
} from '../src/explainer/prescription-summary.js';

const ITEMS: ConfirmItem[] = [
  {
    brandName: 'Napa Extend',
    dosageStrength: '665mg',
    form: 'Tablet',
    parsedPattern: '1+0+1',
    mealRelation: 'PC',
    durationDays: 5,
    isCritical: false,
  },
  {
    brandName: 'Seclo',
    dosageStrength: '20mg',
    form: 'Capsule',
    parsedPattern: '1+0+1',
    mealRelation: 'AC',
    durationDays: 14,
    isCritical: false,
  },
];

const NOTES: PrescriptionClinicalNotes = {
  doctorName: 'Dr. Mahmudul Hasan',
  specialty: 'Medicine',
  symptoms: ['Fever', 'Body ache', 'Acidity'],
  diagnosis: 'Viral Fever with Gastritis',
  vitals: ['Temp 100.4 F', 'BP 120/80 mmHg'],
  investigations: ['CBC'],
  advice: ['Drink plenty of water', 'Take rest'],
  followUp: 'After 7 days',
};

describe('Bilingual Prescription Summary Generator', () => {
  it('enriches confirmed medicines with DGDA generic info and bilingual schedules', () => {
    const guides = buildMedicineGuides(ITEMS);
    expect(guides).toHaveLength(2);
    expect(guides[0]).toMatchObject({
      brandName: 'Napa Extend',
      dosageStrength: '665mg',
      genericName: 'Paracetamol',
      isCritical: false,
    });
    expect(guides[0]?.purposeBn).toBeTruthy();
    expect(guides[0]?.purposeEn).toContain('fever');
    expect(guides[0]?.scheduleBn).toContain('৫ দিন');
    expect(guides[0]?.scheduleEn).toContain('for 5 days');
    expect(guides[1]?.genericName).toBe('Omeprazole');
    expect(guides[1]?.scheduleEn).toContain('before meals');
  });

  it('builds a deterministic bilingual overview combining medicines and doctor clinical notes', () => {
    const summary = buildDeterministicPrescriptionSummary(
      ITEMS,
      NOTES,
      new Date('2026-12-12T05:00:00.000Z'),
    );

    expect(summary.generatedAt).toBe('2026-12-12T05:00:00.000Z');
    expect(summary.usedFallback).toBe(false);
    expect(summary.overviewBn).toContain('Dr. Mahmudul Hasan');
    expect(summary.overviewBn).toContain('Viral Fever with Gastritis');
    expect(summary.overviewBn).toContain('Napa Extend 665mg');
    expect(summary.overviewBn).toContain('CBC');
    expect(summary.overviewBn).toContain('After 7 days');

    expect(summary.overviewEn).toContain('Dr. Mahmudul Hasan');
    expect(summary.overviewEn).toContain('Viral Fever with Gastritis');
    expect(summary.overviewEn).toContain('2 medicines');
    expect(summary.overviewEn).toContain('CBC');
    expect(summary.overviewEn).toContain('After 7 days');
  });

  it('says the picked clock times, not morning and night, for a medicine not related to food', async () => {
    const item: ConfirmItem = {
      ...ITEMS[0]!,
      mealRelation: 'NONE',
      times: ['10:30', '16:00'],
    };
    const [guide] = buildMedicineGuides([item]);
    expect(guide!.scheduleEn).toBe('1 at 10:30 AM, 1 at 4:00 PM · for 5 days');
    expect(guide!.scheduleBn).toBe('সকাল ১০:৩০ - ১টি, বিকাল ৪:০০ - ১টি · ৫ দিন');
    // The model may repeat those times without tripping the numeric guard.
    const summary = await generatePrescriptionSummary([item], undefined, {
      customResponse: {
        overviewBn: 'সকাল ১০:৩০ ও বিকাল ৪:০০ টায় খাবেন।',
        overviewEn: 'Take it at 10:30 AM and 4:00 PM.',
      },
    });
    expect(summary.usedFallback).toBe(false);
  });

  it('handles prescriptions without clinical notes cleanly', () => {
    const summary = buildDeterministicPrescriptionSummary(ITEMS);
    expect(summary.overviewBn).toContain('২টি ওষুধ');
    expect(summary.overviewEn).toContain('2 confirmed medicines');
  });

  it('allows legitimate numbers from confirmed medicines and clinical notes in AI output', async () => {
    const allowed = extractAllowedSummaryNumbers(ITEMS, NOTES);
    expect(allowed.has('665')).toBe(true);
    expect(allowed.has('100.4')).toBe(true);
    expect(allowed.has('120')).toBe(true);
    expect(allowed.has('7')).toBe(true);

    const res = await generatePrescriptionSummary(ITEMS, NOTES, {
      customResponse: {
        overviewBn:
          'জ্বর ও গ্যাস্ট্রিকের জন্য ২টি ওষুধ (Napa Extend 665mg ৫ দিন ও Seclo 20mg ১৪ দিন) দেওয়া হয়েছে। ৭ দিন পর ফলো-আপ করুন।',
        overviewEn:
          '2 medicines (Napa Extend 665mg for 5 days and Seclo 20mg for 14 days) were prescribed. Follow up after 7 days.',
      },
    });

    expect(res.usedFallback).toBe(false);
    expect(res.overviewEn).toContain('Napa Extend 665mg for 5 days');
    expect(res.overviewBn).toContain('৭ দিন পর');
  });

  it('rejects AI output with hallucinated dosage numbers and falls back deterministically', async () => {
    const res = await generatePrescriptionSummary(ITEMS, NOTES, {
      customResponse: {
        overviewBn: 'Napa Extend 1000mg ৩০ দিন ধরে খাবেন।',
        overviewEn: 'Take Napa Extend 1000mg for 30 days.',
      },
    });

    expect(res.usedFallback).toBe(true);
    expect(res.overviewEn).not.toContain('1000mg');
    expect(res.overviewEn).toContain('Napa Extend 665mg');
    expect(res.overviewBn).toContain('Napa Extend 665mg');
  });
});
