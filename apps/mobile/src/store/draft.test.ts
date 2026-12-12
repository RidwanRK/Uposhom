import { beforeEach, describe, expect, it } from 'vitest';
import { emptyClinicalNotes, hasClinicalNotes, useDraft } from './draft';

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
