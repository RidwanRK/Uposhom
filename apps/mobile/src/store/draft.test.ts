import { beforeEach, describe, expect, it } from 'vitest';
import { blankItem, emptyClinicalNotes, hasClinicalNotes, useDraft } from './draft';

describe('useDraft brand confirmation state', () => {
  beforeEach(() => useDraft.getState().reset());

  it('requires confirmation only for unmatched and ambiguous items, preserving AI metadata', () => {
    useDraft.getState().start({
      draftId: 'pre_1',
      imageUri: 'file:///rx.jpg',
      transcript: 'Tab. Mapa 500mg\nTab. Napo 500mg\nTab. UnknownHerb 50mg\nCap. Seclo 20mg',
      items: [
        {
          tempId: '1',
          brandName: 'Napa',
          rawBrandName: 'Mapa',
          brandMatchStatus: 'auto_corrected',
          matchedDrugId: 'dgda-napa-500',
          genericName: 'Paracetamol',
          strength: '500mg',
          form: 'Tablet',
          pattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 5,
          confidence: 0.92,
        },
        {
          tempId: '2',
          brandName: 'Napo',
          rawBrandName: 'Napo',
          brandMatchStatus: 'needs_confirmation',
          brandSuggestions: [
            {
              id: 'dgda-napa-500',
              nameEn: 'Napa',
              nameBn: 'নাপা',
              generic: 'Paracetamol',
              strength: '500mg',
              form: 'Tablet',
              score: 0.85,
            },
          ],
          strength: '500mg',
          form: 'Tablet',
          pattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 5,
          confidence: 0.7,
        },
        {
          tempId: '3',
          brandName: 'UnknownHerb',
          rawBrandName: 'UnknownHerb',
          brandMatchStatus: 'unmatched',
          strength: '50mg',
          form: 'Tablet',
          pattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 7,
          confidence: 0.7,
        },
        {
          tempId: '4',
          brandName: 'Seclo',
          rawBrandName: 'Seclo',
          brandMatchStatus: 'exact',
          matchedDrugId: 'dgda-seclo-20',
          strength: '20mg',
          form: 'Capsule',
          pattern: '1+0+1',
          mealRelation: 'AC',
          durationDays: 14,
          confidence: 0.96,
        },
      ],
    });

    const [autoCorrected, ambiguous, unmatched, exact] = useDraft.getState().items;
    expect(autoCorrected).toMatchObject({
      brandName: 'Napa',
      rawBrandName: 'Mapa',
      brandMatchStatus: 'auto_corrected',
      brandConfirmed: true,
    });
    expect(ambiguous).toMatchObject({
      brandName: 'Napo',
      rawBrandName: 'Napo',
      brandMatchStatus: 'needs_confirmation',
      brandConfirmed: false,
    });
    expect(ambiguous?.brandSuggestions).toHaveLength(1);
    expect(unmatched).toMatchObject({
      brandName: 'UnknownHerb',
      rawBrandName: 'UnknownHerb',
      brandMatchStatus: 'unmatched',
      brandConfirmed: false,
    });
    expect(exact).toMatchObject({
      brandName: 'Seclo',
      brandMatchStatus: 'exact',
      brandConfirmed: true,
    });
  });

  it('startManual drops an earlier scan and gives one empty medicine, with no draft', () => {
    useDraft.getState().start({
      draftId: 'pre_1',
      imageUri: 'file:///rx.jpg',
      transcript: 'Tab. Napa 500mg',
      items: [],
    });
    useDraft.getState().startManual();
    expect(useDraft.getState()).toMatchObject({ draftId: null, imageUri: null, transcript: '' });
    expect(useDraft.getState().items).toHaveLength(1);
    expect(useDraft.getState().items[0]).toMatchObject({ brandName: '', manual: true });
  });

  it('starts manually added items as brandConfirmed', () => {
    expect(blankItem().brandConfirmed).toBe(true);
  });
});

describe('useDraft clinicalNotes', () => {
  beforeEach(() => useDraft.getState().reset());

  it('loads scanned clinicalNotes, supports editing them, and clears on reset', () => {
    expect(hasClinicalNotes(emptyClinicalNotes())).toBe(false);

    useDraft.getState().start({
      draftId: 'pre_1',
      imageUri: 'file:///rx.jpg',
      transcript: 'C/C: Fever\nTab. Napa 500mg',
      items: [
        {
          tempId: '1',
          brandName: 'Napa',
          strength: '500mg',
          form: 'Tablet',
          pattern: '1+0+1',
          mealRelation: 'PC',
          durationDays: 5,
          confidence: 0.95,
        },
      ],
      clinicalNotes: {
        doctorName: 'Dr. Mahmudul Hasan',
        symptoms: ['Fever'],
        vitals: ['Temp 100.4 F'],
        investigations: [],
        advice: ['Rest'],
        followUp: 'After 7 days',
      },
    });

    expect(hasClinicalNotes(useDraft.getState().clinicalNotes)).toBe(true);
    expect(useDraft.getState().clinicalNotes.doctorName).toBe('Dr. Mahmudul Hasan');

    useDraft.getState().updateNotes({
      diagnosis: 'Viral Fever',
      symptoms: ['Fever', 'Body ache'],
    });

    expect(useDraft.getState().clinicalNotes).toMatchObject({
      doctorName: 'Dr. Mahmudul Hasan',
      diagnosis: 'Viral Fever',
      symptoms: ['Fever', 'Body ache'],
      followUp: 'After 7 days',
    });

    useDraft.getState().reset();
    expect(hasClinicalNotes(useDraft.getState().clinicalNotes)).toBe(false);
  });
});
