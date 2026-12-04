/**
 * Bilingual Brand Matching & Trigram Search Engine
 *
 * Implements prescription brand verification and typed-entry autocomplete
 * according to Master Plan section 5 (Intake & Drug-Name Search):
 * - Latin input: fuzzy-matched with pg_trgm similarity algorithm on name_en
 * - Bangla input: matched against name_bn and bn_aliases with phonetic normalization
 * - High confidence threshold (>= 0.75) for auto-match, flagging lower scores for visual confirmation
 */

import fs from 'node:fs';
import path from 'node:path';
import type { DgdaDrugRecord } from '../agents/generic-agent.js';

export type MatchReason =
  | 'EXACT_LATIN'
  | 'EXACT_BANGLA'
  | 'ALIAS_MATCH'
  | 'PREFIX_MATCH'
  | 'TRIGRAM_FUZZY'
  | 'NO_MATCH';

export interface BrandMatchCandidate {
  drug: DgdaDrugRecord;
  score: number; // 0.0 to 1.0
  matchReason: MatchReason;
  matchedOnText: string;
}

export interface BrandMatchResult {
  matched: boolean;
  bestMatch?: BrandMatchCandidate;
  candidates: BrandMatchCandidate[];
  isHighConfidence: boolean; // score >= 0.75
}

let cachedCatalog: DgdaDrugRecord[] | null = null;
let cachedById: Map<string, DgdaDrugRecord> | null = null;

/** The drug catalogue (data/dgda-drugs.json, built by `pnpm drugs:import`), loaded once. */
export function loadDgdaCatalog(): DgdaDrugRecord[] {
  if (cachedCatalog) return cachedCatalog;
  try {
    const candidatePaths = [
      path.resolve(process.cwd(), 'data/dgda-drugs.json'),
      path.resolve(process.cwd(), '../../data/dgda-drugs.json'),
    ];
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        cachedCatalog = JSON.parse(fs.readFileSync(p, 'utf-8'));
        return cachedCatalog!;
      }
    }
  } catch {
    // fallback
  }
  return [];
}

export function getDrugById(id: string): DgdaDrugRecord | undefined {
  cachedById ??= new Map(loadDgdaCatalog().map((d) => [d.id, d]));
  return cachedById.get(id);
}

/** Per-drug strings the matcher compares against, computed once per catalogue array. */
interface IndexedDrug {
  drug: DgdaDrugRecord;
  lowerName: string;
  nameTrigrams: Set<string>;
  normNameBn: string;
  aliases: { raw: string; lower: string; normBn: string }[];
}

const indexCache = new WeakMap<DgdaDrugRecord[], IndexedDrug[]>();

function indexOf(drugs: DgdaDrugRecord[]): IndexedDrug[] {
  let index = indexCache.get(drugs);
  if (!index) {
    index = drugs.map((drug) => {
      const lowerName = drug.nameEn.toLowerCase();
      return {
        drug,
        lowerName,
        nameTrigrams: generateTrigrams(lowerName),
        normNameBn: normalizeBanglaText(drug.nameBn),
        aliases: (drug.bnAliases ?? []).map((raw) => ({
          raw,
          lower: raw.toLowerCase(),
          normBn: normalizeBanglaText(raw),
        })),
      };
    });
    indexCache.set(drugs, index);
  }
  return index;
}

function trigramSimilarity(triA: Set<string>, triB: Set<string>): number {
  let intersectionSize = 0;
  for (const tri of triA) {
    if (triB.has(tri)) intersectionSize++;
  }
  const unionSize = triA.size + triB.size - intersectionSize;
  return unionSize === 0 ? 0 : Number((intersectionSize / unionSize).toFixed(4));
}

/**
 * Generates trigrams identical to PostgreSQL pg_trgm extension.
 * Pads string with two leading spaces and one trailing space, then extracts 3-char slices.
 */
export function generateTrigrams(text: string): Set<string> {
  const normalized = `  ${text.toLowerCase().trim()} `;
  const trigrams = new Set<string>();
  for (let i = 0; i <= normalized.length - 3; i++) {
    trigrams.add(normalized.substring(i, i + 3));
  }
  return trigrams;
}

/**
 * Computes pg_trgm Jaccard similarity: |A ∩ B| / |A ∪ B|
 */
export function computeTrigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return trigramSimilarity(generateTrigrams(a), generateTrigrams(b));
}

/**
 * Normalizes Bangla characters for robust comparison across phonetic variations:
 * - য় and য়
 * - ণ and ন
 * - শ, ষ, and স
 * - ী and ি, ূ and ু
 */
export function normalizeBanglaText(text: string): string {
  return text
    .trim()
    .replace(/\u09DF/g, '\u09AF\u09BC') // Normalize য় / য়
    .replace(/ণ/g, 'ন')
    .replace(/[ষশ]/g, 'স')
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .toLowerCase();
}

/**
 * Detects if a string is predominantly Bangla script.
 */
export function isBanglaScript(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

/**
 * Matches a query against the DGDA catalog using bilingual logic.
 */
export function matchBrand(
  query: string,
  catalog?: DgdaDrugRecord[],
  limit = 5,
): BrandMatchResult {
  const drugs = catalog || loadDgdaCatalog();
  const rawTrimmed = query.trim();
  if (!rawTrimmed) {
    return { matched: false, candidates: [], isHighConfidence: false };
  }

  const isBangla = isBanglaScript(rawTrimmed);
  const candidates: BrandMatchCandidate[] = [];

  if (isBangla) {
    const normalizedQuery = normalizeBanglaText(rawTrimmed);

    for (const { drug, normNameBn, aliases } of indexOf(drugs)) {
      // Exact Bangla name match
      if (normNameBn === normalizedQuery || drug.nameBn === rawTrimmed) {
        candidates.push({
          drug,
          score: 1.0,
          matchReason: 'EXACT_BANGLA',
          matchedOnText: drug.nameBn,
        });
        continue;
      }

      // Check Bangla aliases
      const alias = aliases.find((a) => a.normBn === normalizedQuery || a.raw === rawTrimmed);
      if (alias) {
        candidates.push({
          drug,
          score: 0.95,
          matchReason: 'ALIAS_MATCH',
          matchedOnText: alias.raw,
        });
        continue;
      }

      // Substring / Prefix match in Bangla
      if (normNameBn.startsWith(normalizedQuery) || normalizedQuery.startsWith(normNameBn)) {
        const ratio =
          Math.min(normalizedQuery.length, normNameBn.length) /
          Math.max(normalizedQuery.length, normNameBn.length);
        candidates.push({
          drug,
          score: Number((0.85 * ratio).toFixed(2)),
          matchReason: 'PREFIX_MATCH',
          matchedOnText: drug.nameBn,
        });
      }
    }
  } else {
    // Latin / English search
    const lowerQuery = rawTrimmed.toLowerCase();
    const queryTrigrams = generateTrigrams(lowerQuery);

    for (const { drug, lowerName, nameTrigrams, aliases } of indexOf(drugs)) {
      // Exact Latin match
      if (lowerName === lowerQuery) {
        candidates.push({
          drug,
          score: 1.0,
          matchReason: 'EXACT_LATIN',
          matchedOnText: drug.nameEn,
        });
        continue;
      }

      // Alias match in Latin (e.g. "Napa 500")
      const alias = aliases.find((a) => a.lower === lowerQuery);
      if (alias) {
        candidates.push({
          drug,
          score: 0.98,
          matchReason: 'ALIAS_MATCH',
          matchedOnText: alias.raw,
        });
        continue;
      }

      // Prefix match
      if (lowerName.startsWith(lowerQuery) || lowerQuery.startsWith(lowerName)) {
        const ratio =
          Math.min(lowerQuery.length, lowerName.length) /
          Math.max(lowerQuery.length, lowerName.length);
        candidates.push({
          drug,
          score: Number((0.88 * ratio).toFixed(2)),
          matchReason: 'PREFIX_MATCH',
          matchedOnText: drug.nameEn,
        });
        continue;
      }

      // Trigram fuzzy similarity (pg_trgm equivalent)
      const sim = trigramSimilarity(queryTrigrams, nameTrigrams);
      if (sim >= 0.35) {
        candidates.push({
          drug,
          score: sim,
          matchReason: 'TRIGRAM_FUZZY',
          matchedOnText: drug.nameEn,
        });
      }
    }
  }

  // Highest score first; on a tie, hand-verified entries, then shorter names (the plain brand
  // before its variants), so "Napa" shows the curated Napa ahead of its many strengths and forms.
  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      Number(Boolean(b.drug.verified)) - Number(Boolean(a.drug.verified)) ||
      a.drug.nameEn.length - b.drug.nameEn.length,
  );

  const bestMatch = candidates[0];
  const matched = Boolean(bestMatch && bestMatch.score >= 0.35);
  const isHighConfidence = Boolean(bestMatch && bestMatch.score >= 0.75);

  return {
    matched,
    bestMatch,
    candidates: candidates.slice(0, limit),
    isHighConfidence,
  };
}

/**
 * Autocomplete brand name search for mobile typed-entry fallback.
 */
export function autocompleteBrandNames(
  query: string,
  limit = 5,
  catalog?: DgdaDrugRecord[],
): BrandMatchCandidate[] {
  return matchBrand(query, catalog, limit).candidates;
}
