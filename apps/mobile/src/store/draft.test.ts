import { beforeEach, describe, expect, it } from 'vitest';
import { blankItem, useDraft } from './draft';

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

  it('starts manually added items as brandConfirmed', () => {
    expect(blankItem().brandConfirmed).toBe(true);
  });
});
