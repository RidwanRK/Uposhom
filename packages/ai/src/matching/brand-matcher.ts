/**
 * Bilingual Brand Matching, Edit-Distance & Trigram Search Engine
 *
 * Implements prescription brand verification, single-character typo correction,
 * and typed-entry autocomplete according to Master Plan section 5:
 * - Latin input: exact, alias, prefix, Damerau-Levenshtein edit distance (catches 1-2 char
 *   typos & transpositions even on short names), and pg_trgm trigram similarity
 * - Bangla input: phonetic normalization + exact, alias, prefix, and edit-distance fallback
 * - Optional strength/form hints from OCR to disambiguate look-alike brands
 * - Ambiguity detection (`isAmbiguous`) so tied look-alike brands are never silently overwritten
 */

import fs from 'node:fs';
import path from 'node:path';
import type { DgdaDrugRecord } from '../agents/generic-agent.js';

export type MatchReason =
  | 'EXACT_LATIN'
  | 'EXACT_BANGLA'
  | 'ALIAS_MATCH'
  | 'PREFIX_MATCH'
  | 'EDIT_DISTANCE'
  | 'TRIGRAM_FUZZY'
  | 'NO_MATCH';

export interface BrandMatchHints {
  strength?: string;
  form?: string;
}

export interface BrandMatchCandidate {
  drug: DgdaDrugRecord;
  score: number; // 0.0 to 1.0
  matchReason: MatchReason;
  matchedOnText: string;
  editDistance?: number;
  strengthMatched?: boolean;
  formMatched?: boolean;
}

export interface BrandMatchResult {
  matched: boolean;
  bestMatch?: BrandMatchCandidate;
  candidates: BrandMatchCandidate[];
  /** Top candidates deduplicated by distinct brand name (useful for confirmation chips). */
  distinctCandidates: BrandMatchCandidate[];
  isHighConfidence: boolean; // score >= 0.75
  /** True when a different brand name is close enough in score that auto-correction is unsafe. */
  isAmbiguous: boolean;
}

/** Minimum score margin over the next distinct brand to consider a fuzzy match unambiguous. */
const AMBIGUITY_MARGIN = 0.06;
/** Contextual boost applied to fuzzy matches when OCR strength/form agrees with catalog entry. */
const STRENGTH_HINT_BOOST = 0.06;
const FORM_HINT_BOOST = 0.04;
const MAX_FUZZY_SCORE = 0.95;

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
  normStrength: string;
  formFam: string;
  normNameBn: string;
  aliases: { raw: string; lower: string; normBn: string; isBn: boolean }[];
}

interface LatinNameGroup {
  lowerName: string;
  nameTrigrams: Set<string>;
  items: IndexedDrug[];
}

interface IndexedCatalog {
  all: IndexedDrug[];
  latinGroups: LatinNameGroup[];
}

const indexCache = new WeakMap<DgdaDrugRecord[], IndexedCatalog>();

export function normalizeStrength(strength?: string): string {
  if (!strength) return '';
  return strength.toLowerCase().replace(/\s+/g, '').trim();
}

export function formFamily(form?: string): string {
  if (!form) return '';
  const f = form.toLowerCase().trim();
  if (!f) return '';
  if (f.includes('tablet') || f === 'tab' || f.startsWith('tab ')) return 'tablet';
  if (f.includes('capsule') || f === 'cap' || f.startsWith('cap ')) return 'capsule';
  if (
    f.includes('syrup') ||
    f.includes('suspension') ||
    f.includes('solution') ||
    f.includes('elixir') ||
    f.includes('drop')
  ) {
    return 'liquid';
  }
  if (
    f.includes('injection') ||
    f.includes('infusion') ||
    f.includes('vial') ||
    f.includes('ampoule')
  ) {
    return 'injection';
  }
  if (
    f.includes('cream') ||
    f.includes('ointment') ||
    f.includes('gel') ||
    f.includes('lotion')
  ) {
    return 'topical';
  }
  if (f.includes('inhaler') || f.includes('spray') || f.includes('nebulis')) return 'inhaler';
  if (f.includes('suppository')) return 'suppository';
  if (f.includes('powder') || f.includes('sachet')) return 'powder';
  return f;
}

function strengthMatches(normHint: string, normDrugStrength: string): boolean {
  if (!normHint || !normDrugStrength) return false;
  return normHint === normDrugStrength || normDrugStrength.startsWith(`${normHint}/`);
}

function indexOf(drugs: DgdaDrugRecord[]): IndexedCatalog {
  let index = indexCache.get(drugs);
  if (!index) {
    const all: IndexedDrug[] = [];
    const groupMap = new Map<string, IndexedDrug[]>();

    for (const drug of drugs) {
      const lowerName = drug.nameEn.toLowerCase();
      const entry: IndexedDrug = {
        drug,
        lowerName,
        normStrength: normalizeStrength(drug.strength),
        formFam: formFamily(drug.form),
        normNameBn: normalizeBanglaText(drug.nameBn),
        aliases: (drug.bnAliases ?? []).map((raw) => ({
          raw,
          lower: raw.toLowerCase(),
          normBn: normalizeBanglaText(raw),
          isBn: isBanglaScript(raw),
        })),
      };
      all.push(entry);
      const bucket = groupMap.get(lowerName);
      if (bucket) bucket.push(entry);
      else groupMap.set(lowerName, [entry]);
    }

    const latinGroups: LatinNameGroup[] = [];
    for (const [lowerName, items] of groupMap) {
      latinGroups.push({
        lowerName,
        nameTrigrams: generateTrigrams(lowerName),
        items,
      });
    }

    index = { all, latinGroups };
    indexCache.set(drugs, index);
  }
  return index;
}

// Reusable scratch buffers for zero-allocation bounded Damerau-Levenshtein
let dlPrev2 = new Int32Array(128);
let dlPrev = new Int32Array(128);
let dlCurr = new Int32Array(128);

function ensureDlBuffers(size: number): void {
  if (dlPrev.length < size) {
    const next = Math.max(size, dlPrev.length * 2);
    dlPrev2 = new Int32Array(next);
    dlPrev = new Int32Array(next);
    dlCurr = new Int32Array(next);
  }
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) edit distance bounded by `maxDistance`.
 * Handles substitutions, insertions, deletions, and adjacent character transpositions.
 * Returns `maxDistance + 1` as soon as it is certain the true distance exceeds `maxDistance`.
 */
export function damerauLevenshtein(a: string, b: string, maxDistance = 2): number {
  const m = a.length;
  const n = b.length;
  if (a === b) return 0;
  if (Math.abs(m - n) > maxDistance) return maxDistance + 1;
  if (m === 0) return n <= maxDistance ? n : maxDistance + 1;
  if (n === 0) return m <= maxDistance ? m : maxDistance + 1;

  ensureDlBuffers(n + 1);
  let prev2 = dlPrev2;
  let prev = dlPrev;
  let curr = dlCurr;

  for (let j = 0; j <= n; j++) prev[j] = j;

  let prevRowMin = 0;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let currRowMin = i;
    const ai = a.charCodeAt(i - 1);
    const aiPrev = i > 1 ? a.charCodeAt(i - 2) : -1;

    for (let j = 1; j <= n; j++) {
      const bj = b.charCodeAt(j - 1);
      const cost = ai === bj ? 0 : 1;
      let val = prev[j]! + 1; // deletion
      const ins = curr[j - 1]! + 1; // insertion
      if (ins < val) val = ins;
      const sub = prev[j - 1]! + cost; // substitution
      if (sub < val) val = sub;
      if (i > 1 && j > 1 && ai === b.charCodeAt(j - 2) && aiPrev === bj) {
        const trans = prev2[j - 2]! + 1; // transposition
        if (trans < val) val = trans;
      }
      curr[j] = val;
      if (val < currRowMin) currRowMin = val;
    }

    if (currRowMin > maxDistance && prevRowMin > maxDistance) {
      return maxDistance + 1;
    }
    prevRowMin = currRowMin;
    const tmp = prev2;
    prev2 = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n]! <= maxDistance ? prev[n]! : maxDistance + 1;
}

function maxAllowedEditDistance(length: number): number {
  if (length <= 2) return 0;
  if (length <= 4) return 1;
  return 2;
}

function editDistanceScore(dist: number, lenA: number, lenB: number): number {
  const maxLen = Math.max(lenA, lenB);
  if (maxLen === 0) return 0;
  return Math.min(0.94, Number((1 - dist / maxLen).toFixed(4)));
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
 * Returns true if two drug entries represent the same brand family (e.g. "Seclo" and "Seclo 20"
 * sharing the same generic), rather than two distinct look-alike brands.
 */
function isSameBrandFamily(a: DgdaDrugRecord, b: DgdaDrugRecord): boolean {
  const nameA = a.nameEn.toLowerCase();
  const nameB = b.nameEn.toLowerCase();
  if (nameA === nameB) return true;

  if (a.generic.toLowerCase() !== b.generic.toLowerCase()) return false;
  const shorter = nameA.length < nameB.length ? nameA : nameB;
  const longer = nameA.length < nameB.length ? nameB : nameA;
  // e.g. "seclo" vs "seclo 20"
  return longer.startsWith(`${shorter} `) && /^\d/.test(longer.slice(shorter.length + 1));
}

function applyHints(
  baseScore: number,
  isExact: boolean,
  entry: IndexedDrug,
  normHintStrength: string,
  hintFormFam: string,
): { score: number; strengthMatched: boolean; formMatched: boolean } {
  const sMatch = strengthMatches(normHintStrength, entry.normStrength);
  const fMatch = Boolean(hintFormFam && entry.formFam && hintFormFam === entry.formFam);

  if (isExact) {
    return { score: baseScore, strengthMatched: sMatch, formMatched: fMatch };
  }

  let boosted = baseScore;
  if (sMatch) boosted += STRENGTH_HINT_BOOST;
  if (fMatch) boosted += FORM_HINT_BOOST;
  return {
    score: Math.min(MAX_FUZZY_SCORE, Number(boosted.toFixed(4))),
    strengthMatched: sMatch,
    formMatched: fMatch,
  };
}

/**
 * Matches a query against the DGDA catalog using bilingual exact, alias, prefix,
 * Damerau-Levenshtein edit distance, and trigram logic.
 */
export function matchBrand(
  query: string,
  catalog?: DgdaDrugRecord[],
  limit = 5,
  hints?: BrandMatchHints,
): BrandMatchResult {
  const drugs = catalog || loadDgdaCatalog();
  const rawTrimmed = query.trim();
  if (!rawTrimmed) {
    return {
      matched: false,
      candidates: [],
      distinctCandidates: [],
      isHighConfidence: false,
      isAmbiguous: false,
    };
  }

  const normHintStrength = normalizeStrength(hints?.strength);
  const hintFormFam = formFamily(hints?.form);
  const isBangla = isBanglaScript(rawTrimmed);
  const candidates: BrandMatchCandidate[] = [];
  const indexed = indexOf(drugs);

  if (isBangla) {
    const normalizedQuery = normalizeBanglaText(rawTrimmed);
    const maxDist = maxAllowedEditDistance(normalizedQuery.length);

    for (const entry of indexed.all) {
      const { drug, normNameBn, aliases } = entry;

      // Exact Bangla name match
      if (normNameBn === normalizedQuery || drug.nameBn === rawTrimmed) {
        const { score, strengthMatched, formMatched } = applyHints(
          1.0,
          true,
          entry,
          normHintStrength,
          hintFormFam,
        );
        candidates.push({
          drug,
          score,
          matchReason: 'EXACT_BANGLA',
          matchedOnText: drug.nameBn,
          editDistance: 0,
          strengthMatched,
          formMatched,
        });
        continue;
      }

      // Check Bangla aliases
      const alias = aliases.find((a) => a.normBn === normalizedQuery || a.raw === rawTrimmed);
      if (alias) {
        const { score, strengthMatched, formMatched } = applyHints(
          0.95,
          true,
          entry,
          normHintStrength,
          hintFormFam,
        );
        candidates.push({
          drug,
          score,
          matchReason: 'ALIAS_MATCH',
          matchedOnText: alias.raw,
          editDistance: 0,
          strengthMatched,
          formMatched,
        });
        continue;
      }

      let bestScore = 0;
      let bestReason: MatchReason = 'NO_MATCH';
      let bestText = drug.nameBn;
      let bestEditDist: number | undefined;

      // Substring / Prefix match in Bangla
      if (
        normNameBn &&
        (normNameBn.startsWith(normalizedQuery) || normalizedQuery.startsWith(normNameBn))
      ) {
        const ratio =
          Math.min(normalizedQuery.length, normNameBn.length) /
          Math.max(normalizedQuery.length, normNameBn.length);
        bestScore = Number((0.85 * ratio).toFixed(4));
        bestReason = 'PREFIX_MATCH';
        bestText = drug.nameBn;
      }

      // Edit-distance fallback for Bangla typos (both primary name and Bangla aliases)
      if (maxDist > 0) {
        if (normNameBn && Math.abs(normalizedQuery.length - normNameBn.length) <= maxDist) {
          const dist = damerauLevenshtein(normalizedQuery, normNameBn, maxDist);
          if (dist <= maxDist) {
            const eScore = editDistanceScore(dist, normalizedQuery.length, normNameBn.length);
            if (eScore > bestScore) {
              bestScore = eScore;
              bestReason = 'EDIT_DISTANCE';
              bestText = drug.nameBn;
              bestEditDist = dist;
            }
          }
        }
        for (const a of aliases) {
          if (!a.isBn || Math.abs(normalizedQuery.length - a.normBn.length) > maxDist) continue;
          const dist = damerauLevenshtein(normalizedQuery, a.normBn, maxDist);
          if (dist <= maxDist) {
            const eScore = editDistanceScore(dist, normalizedQuery.length, a.normBn.length);
            if (eScore > bestScore) {
              bestScore = eScore;
              bestReason = 'EDIT_DISTANCE';
              bestText = a.raw;
              bestEditDist = dist;
            }
          }
        }
      }

      if (bestScore >= 0.35) {
        const { score, strengthMatched, formMatched } = applyHints(
          bestScore,
          false,
          entry,
          normHintStrength,
          hintFormFam,
        );
        candidates.push({
          drug,
          score,
          matchReason: bestReason,
          matchedOnText: bestText,
          editDistance: bestEditDist,
          strengthMatched,
          formMatched,
        });
      }
    }
  } else {
    // Latin / English search — evaluated once per unique lowerName group
    const lowerQuery = rawTrimmed.toLowerCase();
    const queryTrigrams = generateTrigrams(lowerQuery);
    const maxDist = maxAllowedEditDistance(lowerQuery.length);

    for (const group of indexed.latinGroups) {
      const { lowerName, nameTrigrams, items } = group;

      // Exact Latin match
      if (lowerName === lowerQuery) {
        for (const entry of items) {
          const { score, strengthMatched, formMatched } = applyHints(
            1.0,
            true,
            entry,
            normHintStrength,
            hintFormFam,
          );
          candidates.push({
            drug: entry.drug,
            score,
            matchReason: 'EXACT_LATIN',
            matchedOnText: entry.drug.nameEn,
            editDistance: 0,
            strengthMatched,
            formMatched,
          });
        }
        continue;
      }

      // Compute group-level fuzzy scores (prefix, edit distance, trigram) once per unique brand name
      let groupScore = 0;
      let groupReason: MatchReason = 'NO_MATCH';
      let groupEditDist: number | undefined;

      if (lowerName.startsWith(lowerQuery) || lowerQuery.startsWith(lowerName)) {
        const ratio =
          Math.min(lowerQuery.length, lowerName.length) /
          Math.max(lowerQuery.length, lowerName.length);
        groupScore = Number((0.88 * ratio).toFixed(4));
        groupReason = 'PREFIX_MATCH';
      }

      if (maxDist > 0 && Math.abs(lowerQuery.length - lowerName.length) <= maxDist) {
        const dist = damerauLevenshtein(lowerQuery, lowerName, maxDist);
        if (dist <= maxDist) {
          const eScore = editDistanceScore(dist, lowerQuery.length, lowerName.length);
          if (eScore > groupScore) {
            groupScore = eScore;
            groupReason = 'EDIT_DISTANCE';
            groupEditDist = dist;
          }
        }
      }

      const sim = trigramSimilarity(queryTrigrams, nameTrigrams);
      if (sim >= 0.35 && sim > groupScore) {
        groupScore = sim;
        groupReason = 'TRIGRAM_FUZZY';
        groupEditDist = undefined;
      }

      // Check per-item aliases (e.g. "Napa 500") and push qualifying items
      for (const entry of items) {
        const alias = entry.aliases.find((a) => a.lower === lowerQuery);
        if (alias) {
          const { score, strengthMatched, formMatched } = applyHints(
            0.98,
            true,
            entry,
            normHintStrength,
            hintFormFam,
          );
          candidates.push({
            drug: entry.drug,
            score,
            matchReason: 'ALIAS_MATCH',
            matchedOnText: alias.raw,
            editDistance: 0,
            strengthMatched,
            formMatched,
          });
          continue;
        }

        if (groupScore >= 0.35) {
          const { score, strengthMatched, formMatched } = applyHints(
            groupScore,
            false,
            entry,
            normHintStrength,
            hintFormFam,
          );
          candidates.push({
            drug: entry.drug,
            score,
            matchReason: groupReason,
            matchedOnText: entry.drug.nameEn,
            editDistance: groupEditDist,
            strengthMatched,
            formMatched,
          });
        }
      }
    }
  }

  // Highest score first; on a tie, prefer matching OCR strength & form, then hand-verified
  // curated entries, then shorter names (plain brand before its variants).
  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      Number(Boolean(b.strengthMatched)) - Number(Boolean(a.strengthMatched)) ||
      Number(Boolean(b.formMatched)) - Number(Boolean(a.formMatched)) ||
      Number(Boolean(b.drug.verified)) - Number(Boolean(a.drug.verified)) ||
      a.drug.nameEn.length - b.drug.nameEn.length,
  );

  // Deduplicate top candidates by brand name for ambiguity check & suggestion chips
  const seenNames = new Set<string>();
  const distinctCandidates: BrandMatchCandidate[] = [];
  for (const c of candidates) {
    const key = c.drug.nameEn.toLowerCase();
    if (!seenNames.has(key)) {
      seenNames.add(key);
      distinctCandidates.push(c);
      if (distinctCandidates.length >= limit) break;
    }
  }

  const bestMatch = candidates[0];
  const matched = Boolean(bestMatch && bestMatch.score >= 0.35);
  const isHighConfidence = Boolean(bestMatch && bestMatch.score >= 0.75);

  const isExact =
    bestMatch?.matchReason === 'EXACT_LATIN' ||
    bestMatch?.matchReason === 'EXACT_BANGLA' ||
    bestMatch?.matchReason === 'ALIAS_MATCH';

  let isAmbiguous = false;
  if (bestMatch && !isExact) {
    const distinctRunnerUp = distinctCandidates.find(
      (c) => !isSameBrandFamily(bestMatch.drug, c.drug),
    );
    if (distinctRunnerUp && bestMatch.score - distinctRunnerUp.score < AMBIGUITY_MARGIN) {
      isAmbiguous = true;
    }
  }

  return {
    matched,
    bestMatch,
    candidates: candidates.slice(0, limit),
    distinctCandidates,
    isHighConfidence,
    isAmbiguous,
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
