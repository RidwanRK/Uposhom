import { describe, it, expect } from 'vitest';
import {
  matchBrand,
  autocompleteBrandNames,
  computeTrigramSimilarity,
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
    expect(unknown.isHighConfidence).toBe(false);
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
