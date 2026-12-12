import { describe, it, expect } from 'vitest';
import {
  matchBrand,
  autocompleteBrandNames,
  computeTrigramSimilarity,
  damerauLevenshtein,
  normalizeBanglaText,
  isBanglaScript,
  loadDgdaCatalog,
  getDrugById,
} from '../src/matching/brand-matcher.js';
import { findGenericAlternatives } from '../src/agents/generic-agent.js';

describe('Bilingual Brand Matching & Trigram Search Engine', () => {
  it('detects Bangla script accurately', () => {
    expect(isBanglaScript('নাপা')).toBe(true);
    expect(isBanglaScript('সেকলো ২০')).toBe(true);
    expect(isBanglaScript('Napa')).toBe(false);
    expect(isBanglaScript('1+0+1')).toBe(false);
  });

  it('computes pg_trgm trigram similarity accurately', () => {
    // Exact identical strings have similarity 1.0
    expect(computeTrigramSimilarity('napa', 'napa')).toBe(1.0);

    // Minor typo or substring
    const simHigh = computeTrigramSimilarity('napa', 'napa extend');
    expect(simHigh).toBeGreaterThan(0.35);

    // Completely distinct strings have near 0 similarity
    const simLow = computeTrigramSimilarity('napa', 'ciprofloxacin');
    expect(simLow).toBeLessThan(0.15);
  });

  it('matches Latin brand names with exact and trigram similarity', () => {
    // Exact match
    const exact = matchBrand('Napa');
    expect(exact.matched).toBe(true);
    expect(exact.isHighConfidence).toBe(true);
    expect(exact.bestMatch?.drug.generic).toBe('Paracetamol');
    expect(exact.bestMatch?.matchReason).toBe('EXACT_LATIN');

    // Case-insensitive
    const lower = matchBrand('seclo 20');
    expect(lower.matched).toBe(true);
    expect(lower.bestMatch?.drug.generic).toBe('Omeprazole');

    // Minor typo / OCR variant
    const fuzzy = matchBrand('Napa Extnd');
    expect(fuzzy.matched).toBe(true);
    expect(fuzzy.bestMatch?.drug.nameEn).toBe('Napa Extend');
    expect(fuzzy.bestMatch?.score).toBeGreaterThan(0.5);
  });

  it('matches Bangla brand names and aliases with phonetic normalization', () => {
    // Exact Bangla
    const exactBn = matchBrand('নাপা');
    expect(exactBn.matched).toBe(true);
    expect(exactBn.isHighConfidence).toBe(true);
    expect(exactBn.bestMatch?.matchReason).toBe('EXACT_BANGLA');

    // Alias match
    const aliasBn = matchBrand('নাপা ৫০০');
    expect(aliasBn.matched).toBe(true);
    expect(aliasBn.bestMatch?.matchReason).toBe('ALIAS_MATCH');

    // Phonetic normalization (e.g. য় vs য়)
    const norm1 = normalizeBanglaText('অ্যাজিথ্রোমাইসিন');
    const norm2 = normalizeBanglaText('অ্যাজিথ্রোমাইসীন'); // diacritic difference
    expect(norm1).toBe(norm2);
  });

  it('provides autocomplete suggestions ordered by similarity for typed fallback', () => {
    const suggestions = autocompleteBrandNames('Nap', 3);
    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    expect(suggestions.length).toBeLessThanOrEqual(3);
    expect(suggestions[0]!.drug.nameEn.toLowerCase()).toContain('nap');
  });

  it('flags unverified or non-existent brand names as low confidence', () => {
    const unknown = matchBrand('XylophoneNonExistentMedicine999');
    expect(unknown.matched).toBe(false);
    expect(unknown.isHighConfidence).toBe(false);
    expect(unknown.isAmbiguous).toBe(false);
  });

  it('computes bounded Damerau-Levenshtein edit distance accurately', () => {
    expect(damerauLevenshtein('napa', 'napa', 2)).toBe(0);
    expect(damerauLevenshtein('mapa', 'napa', 2)).toBe(1); // substitution at start
    expect(damerauLevenshtein('secio', 'seclo', 2)).toBe(1); // substitution in middle
    expect(damerauLevenshtein('sergl', 'sergel', 2)).toBe(1); // deletion
    expect(damerauLevenshtein('npaa', 'napa', 2)).toBe(1); // adjacent transposition
    expect(damerauLevenshtein('napa', 'ciprofloxacin', 2)).toBeGreaterThan(2);
  });

  it('catches unambiguous 1-letter typos on both short and long medicine names', () => {
    // Leading letter typo on a 4-letter name (where trigram Jaccard alone is 0.25 and fails)
    const mapa = matchBrand('Mapa', undefined, 5, { strength: '500mg', form: 'Tablet' });
    expect(mapa.matched).toBe(true);
    expect(mapa.isHighConfidence).toBe(true);
    expect(mapa.isAmbiguous).toBe(false);
    expect(mapa.bestMatch?.drug.nameEn).toBe('Napa');
    expect(mapa.bestMatch?.matchReason).toBe('EDIT_DISTANCE');
    expect(mapa.bestMatch?.editDistance).toBe(1);

    // Middle letter substitution
    const secio = matchBrand('Secio', undefined, 5, { strength: '20mg', form: 'Capsule' });
    expect(secio.matched).toBe(true);
    expect(secio.isHighConfidence).toBe(true);
    expect(secio.isAmbiguous).toBe(false);
    expect(secio.bestMatch?.drug.nameEn).toBe('Seclo');

    // Missing letter
    const sergl = matchBrand('Sergl', undefined, 5, { strength: '20mg', form: 'Capsule' });
    expect(sergl.matched).toBe(true);
    expect(sergl.isHighConfidence).toBe(true);
    expect(sergl.isAmbiguous).toBe(false);
    expect(sergl.bestMatch?.drug.nameEn).toBe('Sergel');

    // Adjacent transposition
    const npaa = matchBrand('Npaa', undefined, 5, { strength: '500mg', form: 'Tablet' });
    expect(npaa.matched).toBe(true);
    expect(npaa.isAmbiguous).toBe(false);
    expect(npaa.bestMatch?.drug.nameEn).toBe('Napa');

    // Longer brand 1-letter typo
    const pantonik = matchBrand('Pantonik', undefined, 5, { strength: '20mg', form: 'Tablet' });
    expect(pantonik.matched).toBe(true);
    expect(pantonik.isHighConfidence).toBe(true);
    expect(pantonik.isAmbiguous).toBe(false);
    expect(pantonik.bestMatch?.drug.nameEn).toBe('Pantonix');
  });

  it('uses strength and form hints to disambiguate close brands', () => {
    // Without hints, Monos is distance 1 from both Monas (5mg Chewable Tablet) and Ponos (100mg Tablet)
    const noHints = matchBrand('Monos');
    expect(noHints.isAmbiguous).toBe(true);

    // With 5mg Tablet hints, Monas wins cleanly over Ponos
    const withHints = matchBrand('Monos', undefined, 5, { strength: '5mg', form: 'Tablet' });
    expect(withHints.matched).toBe(true);
    expect(withHints.isHighConfidence).toBe(true);
    expect(withHints.isAmbiguous).toBe(false);
    expect(withHints.bestMatch?.drug.nameEn).toBe('Monas');
  });

  it('marks tied look-alike brands as ambiguous instead of silently guessing', () => {
    // Napo 500mg Tablet is 1 edit from Napa (Paracetamol), Napro (Naproxen), and Naxo (Naproxen)
    const napo = matchBrand('Napo', undefined, 5, { strength: '500mg', form: 'Tablet' });
    expect(napo.matched).toBe(true);
    expect(napo.isAmbiguous).toBe(true);
    const distinctNames = napo.distinctCandidates.map((c) => c.drug.nameEn);
    expect(distinctNames).toContain('Napa');
    expect(distinctNames).toContain('Napro');
  });

  it('supports 1-character typo fallback for Bangla brand names', () => {
    const bnTypo = matchBrand('নাপো');
    expect(bnTypo.matched).toBe(true);
    expect(bnTypo.bestMatch?.drug.nameEn).toBe('Napa');
    expect(bnTypo.bestMatch?.matchReason).toBe('EDIT_DISTANCE');
  });
});

describe('Imported catalogue (data/dgda-drugs.json)', () => {
  it('holds the full dataset with the curated entries merged in, ids unique', () => {
    const catalog = loadDgdaCatalog();
    expect(catalog.length).toBeGreaterThan(20000);
    expect(new Set(catalog.map((d) => d.id)).size).toBe(catalog.length);
    // Curated ids stay stable: pharmacy stock rows point at them.
    expect(getDrugById('dgda-napa-500')).toMatchObject({ nameEn: 'Napa', nameBn: 'নাপা' });
  });

  it('finds a brand that only the dataset has, with its price and alternatives', () => {
    expect(matchBrand('Curacid').bestMatch?.drug).toMatchObject({
      generic: 'Esomeprazole',
      strength: '20mg',
      indicativePrice: 7,
    });
    const alt = findGenericAlternatives('Curacid');
    expect(alt?.alternatives.length).toBeGreaterThan(0);
    for (const a of alt!.alternatives) {
      expect(a).toMatchObject({
        generic: 'Esomeprazole',
        strength: '20mg',
        form: alt!.original.form,
      });
    }
    const prices = alt!.alternatives.map((a) => a.indicativePrice).filter((p) => p > 0);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('puts the curated entry first among same-name brands', () => {
    expect(matchBrand('Napa').bestMatch?.drug.id).toBe('dgda-napa-500');
  });

  it('answers a query over the whole catalogue in well under 50 ms once indexed', () => {
    matchBrand('warm up the index');
    const started = performance.now();
    for (const q of ['Curacid', 'seclo', 'Napa Extnd', 'নাপা', 'Amlocard 5']) matchBrand(q);
    expect((performance.now() - started) / 5).toBeLessThan(50);
  });
});
