/**
 * Verifies one line of a pharmacy's stock list (a spreadsheet row, or a line read from a photo)
 * against the medicine catalogue.
 *
 * Only an exact brand name with the exact strength, fitting exactly one catalogue medicine, is
 * VERIFIED. A close spelling, a missing or different strength, or several forms that fit is CHECK:
 * the pharmacy picks from the suggestions. Nothing is corrected silently.
 */

import type { DgdaDrugRecord } from '../agents/generic-agent.js';
import {
  damerauLevenshtein,
  formFamily,
  generateTrigrams,
  isBanglaScript,
  loadDgdaCatalog,
  normalizeBanglaText,
} from './brand-matcher.js';

export interface StockLineInput {
  text: string;
  strength?: string | undefined;
  form?: string | undefined;
}

export interface StockLineMatch {
  result: 'VERIFIED' | 'CHECK' | 'NOT_FOUND';
  /** Set only when VERIFIED. */
  drug: DgdaDrugRecord | null;
  /** For CHECK: the likeliest medicines, best first. */
  suggestions: DgdaDrugRecord[];
}

const MAX_SUGGESTIONS = 5;
/** Below this a fuzzy match is more likely a company name or an address than a medicine. */
const MIN_FUZZY_SCORE = 0.55;

// ---------------------------------------------------------------- text

const toLatinDigits = (s: string) =>
  s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - '০'.charCodeAt(0)));

/** Lower case, Latin digits, and Bangla units written as Latin ones. */
function clean(text: string): string {
  return toLatinDigits(text.normalize('NFC'))
    .toLowerCase()
    .replace(/মি\.?\s*গ্রা\.?ম?|মিলিগ্রাম/g, 'mg')
    .replace(/মাইক্রোগ্রাম/g, 'mcg')
    .replace(/মি\.?\s*লি\.?|মিলিলিটার/g, 'ml')
    .replace(/গ্রাম/g, 'g')
    .replace(/[µμ]g/g, 'mcg')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Letters and digits only, so "Napa-Extra", "Napa Extra" and "NAPA EXTRA" are one key. */
const keyOf = (name: string) => normalizeBanglaText(name).replace(/[^a-z0-9ঀ-৿]/g, '');

// ---------------------------------------------------------------- forms

/** How forms are written on invoices, and the word the catalogue uses for them. */
const FORM_WORDS: Array<[RegExp, string]> = [
  [/^(tab|tabs|tablet|tablets|ট্যাব|ট্যাবলেট)$/, 'tablet'],
  [/^(cap|caps|capsule|capsules|ক্যাপ|ক্যাপসুল)$/, 'capsule'],
  [/^(syp|syr|syrup|সিরাপ)$/, 'syrup'],
  [/^(susp|suspension|সাসপেনশন)$/, 'suspension'],
  [/^(inj|injection|ইনজেকশন)$/, 'injection'],
  [/^(infusion|ইনফিউশন)$/, 'infusion'],
  [/^(cream|ক্রিম)$/, 'cream'],
  [/^(oint|ointment|মলম)$/, 'ointment'],
  [/^(gel|জেল)$/, 'gel'],
  [/^(lotion|লোশন)$/, 'lotion'],
  [/^(drop|drops|ড্রপ)$/, 'drop'],
  [/^(supp|suppository|suppositories|সাপোজিটরি)$/, 'suppository'],
  [/^(inhaler|ইনহেলার)$/, 'inhaler'],
  [/^(spray|স্প্রে)$/, 'spray'],
  [/^(sachet|sachets|স্যাশে)$/, 'sachet'],
  [/^(powder|পাউডার)$/, 'powder'],
];

const formWord = (token: string): string | null =>
  FORM_WORDS.find(([re]) => re.test(token.replace(/\.$/, '')))?.[1] ?? null;

const formOf = (text: string): string | null => {
  for (const token of text.split(/[\s,()/-]+/)) {
    const f = formWord(token);
    if (f) return f;
  }
  return null;
};

/** 2: the catalogue's form has that very word; 1: the same kind of form; 0: a different one. */
function formFit(form: string | null, drug: DgdaDrugRecord): 0 | 1 | 2 {
  if (!form) return 1;
  if (drug.form.toLowerCase().includes(form)) return 2;
  return formFamily(form) === formFamily(drug.form) ? 1 : 0;
}

// ---------------------------------------------------------------- strengths

const NUM = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const UNIT = String.raw`(?:mcg|ug|mg|gm|g|ml|miu|iu|units?|%)(?![a-z])`;
const PER = String.raw`(?:${NUM}\s*)?(?:ml|vial|amp(?:oule)?|puff|spray|dose|sachet|actuation)(?![a-z])`;
/** 500mg, 500mg+65mg, 500+125 mg, 120mg/5ml, (125mg+31.25mg)/5ml, 1%. */
const STRENGTH_RE = new RegExp(
  String.raw`(?<![a-z\d.])\(?(?:${NUM}\s*(?:${UNIT})?\s*[+/]\s*)*${NUM}\s*${UNIT}\)?(?:\s*/\s*${PER})?`,
  'g',
);

interface Part {
  value: number;
  unit: string;
}
interface Strength {
  parts: Part[];
  /** '5ml', '1vial', or '' when the strength is per tablet or capsule. */
  per: string;
}

const UNIT_BASE: Record<string, { unit: string; factor: number }> = {
  g: { unit: 'mg', factor: 1000 },
  gm: { unit: 'mg', factor: 1000 },
  mg: { unit: 'mg', factor: 1 },
  mcg: { unit: 'mg', factor: 0.001 },
  ug: { unit: 'mg', factor: 0.001 },
  miu: { unit: 'iu', factor: 1_000_000 },
};

/** Null when the text is not a strength we can compare exactly. */
function parseStrength(text: string): Strength | null {
  let s = clean(text)
    .replace(/[\s,()]/g, '')
    .replace(/&/g, '+');
  let per = '';
  const perMatch = new RegExp(String.raw`/(\d+(?:\.\d+)?)?([a-z]+)$`).exec(s);
  // "/5ml" and "/vial" say how much holds the dose; "500/125mg" is two ingredients.
  if (perMatch && !UNIT_BASE[perMatch[2]!] && perMatch[2] !== 'iu') {
    const unit = perMatch[2]!.replace(/^amp$/, 'ampoule').replace(/^vail$/, 'vial');
    per = `${Number(perMatch[1] ?? 1)}${unit}`;
    s = s.slice(0, perMatch.index);
  }
  const raw = s.split(/[+/]/).map((p) => /^(\d+(?:\.\d+)?)([a-z%]*)$/.exec(p));
  if (raw.some((m) => !m)) return null;
  let unit = '';
  const parts: Part[] = [];
  // "500+125mg": a number without a unit takes the one after it.
  for (const m of raw.reverse()) {
    unit = m![2]! || unit;
    if (!unit) return null;
    const base = UNIT_BASE[unit];
    parts.push({
      value: Number((Number(m![1]) * (base?.factor ?? 1)).toPrecision(10)),
      unit: base?.unit ?? unit.replace(/^units$/, 'unit'),
    });
  }
  parts.sort((a, b) => a.unit.localeCompare(b.unit) || a.value - b.value);
  return { parts, per };
}

const sameParts = (a: Part[], b: Part[]) =>
  a.length === b.length && a.every((p, i) => p.value === b[i]!.value && p.unit === b[i]!.unit);

/** Combination tablets are often sold by their total: Moxaclav 625 is 500mg+125mg. */
const totalOf = (s: Strength): Part | null =>
  s.parts.length > 1 && !s.per && s.parts.every((p) => p.unit === s.parts[0]!.unit)
    ? { unit: s.parts[0]!.unit, value: s.parts.reduce((sum, p) => sum + p.value, 0) }
    : null;

/** What the line says about strength: exact ("500mg"), or only a number after the name ("Napa 500"). */
type Wanted = { kind: 'EXACT'; strength: Strength } | { kind: 'NUMBER'; value: number } | null;

function strengthFits(wanted: Wanted, drugStrength: string): boolean {
  if (!wanted) return false;
  const have = parseStrength(drugStrength);
  if (!have) return false;
  const total = totalOf(have);
  if (wanted.kind === 'NUMBER') {
    // A bare number may be a quantity, so it counts only against a plain per-tablet strength.
    if (have.per) return false;
    if (total) return total.value === wanted.value;
    const printed = /^(\d+(?:\.\d+)?)(?:mg|mcg|iu)$/.exec(drugStrength.toLowerCase().trim());
    return !!printed && Number(printed[1]) === wanted.value;
  }
  const want = wanted.strength;
  if (want.per === have.per) {
    if (sameParts(want.parts, have.parts)) return true;
    return !!total && want.parts.length === 1 && sameParts(want.parts, [total]);
  }
  // "Ceftriaxone 1gm inj" for 1gm/vial. A missing "/5ml" is not filled in: it changes the dose.
  return !want.per && !/ml$/.test(have.per) && sameParts(want.parts, have.parts);
}

/** The strength in a line. Bottle and tube sizes ("100ml", "10gm" beside "1%") are not strengths. */
function findStrength(text: string): { strength: Strength; index: number } | null {
  const found = [...text.matchAll(STRENGTH_RE)].flatMap((m) => {
    const strength = parseStrength(m[0]);
    if (!strength || strength.parts.every((p) => p.unit === 'ml')) return [];
    return [{ strength, index: m.index, size: /\d\s*gm?\)?$/.test(m[0]) }];
  });
  return found.find((f) => !f.size) ?? found[0] ?? null;
}

// ---------------------------------------------------------------- names

interface NameIndex {
  /** Catalogue names as printed ("seclo20", "adam33"). */
  exact: Map<string, DgdaDrugRecord[]>;
  /** Names and aliases without a form word or a trailing strength ("seclo", "napa"). */
  base: Map<string, DgdaDrugRecord[]>;
  /** The `base` names, and which of them contain each trigram: finds close spellings quickly. */
  names: Array<{ key: string; trigrams: number }>;
  byTrigram: Map<string, number[]>;
}

const indexes = new WeakMap<DgdaDrugRecord[], NameIndex>();

/** Words without form words, and without the numbers at the end (kept in `numbers`). */
function splitName(name: string): { words: string[]; numbers: number[] } {
  const words = clean(name)
    .split(' ')
    .filter((w) => w && !formWord(w));
  const numbers: number[] = [];
  while (words.length > 1 && /^\d+(?:\.\d+)?$/.test(words[words.length - 1]!)) {
    numbers.unshift(Number(words.pop()));
  }
  return { words, numbers };
}

function indexOf(catalog: DgdaDrugRecord[]): NameIndex {
  const cached = indexes.get(catalog);
  if (cached) return cached;
  const index: NameIndex = { exact: new Map(), base: new Map(), names: [], byTrigram: new Map() };
  const add = (map: Map<string, DgdaDrugRecord[]>, key: string, drug: DgdaDrugRecord) => {
    if (!key) return;
    const list = map.get(key);
    if (!list) map.set(key, [drug]);
    else if (!list.includes(drug)) list.push(drug);
  };
  for (const drug of catalog) {
    for (const name of [drug.nameEn, drug.nameBn]) add(index.exact, keyOf(clean(name)), drug);
    for (const name of [drug.nameEn, drug.nameBn, ...(drug.bnAliases ?? [])]) {
      add(index.base, keyOf(splitName(name).words.join(' ')), drug);
    }
  }
  for (const key of index.base.keys()) {
    const trigrams = generateTrigrams(key);
    const id = index.names.push({ key, trigrams: trigrams.size }) - 1;
    for (const t of trigrams) {
      const ids = index.byTrigram.get(t);
      if (ids) ids.push(id);
      else index.byTrigram.set(t, [id]);
    }
  }
  indexes.set(catalog, index);
  return index;
}

/**
 * Catalogue names spelled nearly like `key`, with a score from 0 to 1. A spreadsheet can hold
 * thousands of unknown names, so this only looks at names that share trigrams with it, where
 * `matchBrand` compares the whole catalogue.
 */
function closeNames(key: string, index: NameIndex): Array<{ key: string; score: number }> {
  const trigrams = generateTrigrams(key);
  const shared = new Map<number, number>();
  for (const t of trigrams) {
    for (const id of index.byTrigram.get(t) ?? []) shared.set(id, (shared.get(id) ?? 0) + 1);
  }
  const maxEdits = key.length <= 4 ? 1 : 2;
  const found: Array<{ key: string; score: number }> = [];
  for (const [id, n] of shared) {
    if (n < 2) continue;
    const name = index.names[id]!;
    const longest = Math.max(key.length, name.key.length);
    const edits = damerauLevenshtein(key, name.key, maxEdits);
    const score = Math.max(
      n / (trigrams.size + name.trigrams - n),
      edits <= maxEdits ? 1 - edits / longest : 0,
    );
    if (score >= MIN_FUZZY_SCORE) found.push({ key: name.key, score });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 12);
}

/** Where a name ends on an invoice: pack sizes, quantities, prices, batch and expiry. */
const TAIL_RE =
  /(?:\b\d+\s*[x×*]\s*\d+|\s[x×*]\s*\d+|\b\d+\s*'?s\b|\b\d+\s*(?:pcs?|pieces?|box(?:es)?|strips?|pata|bottles?|packs?)\b|\b(?:qty|quantity|batch|b\.?\s?no|lot|exp|mfg|tk|bdt|mrp|rate|price)\b|৳|@|\d+\s*(?:পিস|পাতা|বক্স|টি|টা)|\b\d+[/-]\d+[/-]?\d*\b|\b\d+\.\d{2}\b).*$/;

/** Invoice words that are never a medicine, when no catalogue name is exactly that. */
const NOT_MEDICINE_RE =
  /^(?:sub\s?total|grand\s?total|total|net|discount|vat|invoice|date|address|phone|mobile|customer|signature|thank|page|amount|মোট|তারিখ|ঠিকানা|ফোন|মোবাইল|ছাড়|স্বাক্ষর)(?![a-zঀ-৿])/;

// ---------------------------------------------------------------- matching

/**
 * The same medicine can be listed twice (two sources). Hand-verified copies come first, then
 * catalogue order: the same copy the app's medicine search shows, so orders and stock agree.
 */
function distinct(drugs: DgdaDrugRecord[]): DgdaDrugRecord[] {
  const seen = new Set<string>();
  return [...drugs]
    .sort((a, b) => Number(Boolean(b.verified)) - Number(Boolean(a.verified)))
    .filter((d) => {
      const key = [keyOf(d.nameEn), d.generic, d.strength, d.form, d.manufacturer]
        .join('|')
        .toLowerCase();
      return !seen.has(key) && !!seen.add(key);
    });
}

const notFound: StockLineMatch = { result: 'NOT_FOUND', drug: null, suggestions: [] };

/** See the file header. `catalog` is for tests. */
export function matchStockLine(
  input: StockLineInput,
  catalog: DgdaDrugRecord[] = loadDgdaCatalog(),
): StockLineMatch {
  // "1. Tab. Napa 500mg 10x10 120.00": drop the serial number and the bullet.
  const text = clean(input.text).replace(/^(?:#|no\.?\s*)?\d{1,3}\s*[.):]\s+|^[-*•]\s*/, '');
  if (!/[a-zঀ-৿]/.test(text)) return notFound;

  const form = (input.form && formOf(clean(input.form))) || formOf(text);
  const inText = findStrength(text);
  let wanted: Wanted = null;
  const given = input.strength ? clean(input.strength) : '';
  if (given) {
    const strength = findStrength(given)?.strength;
    if (strength) wanted = { kind: 'EXACT', strength };
    else if (/^\d+(?:\.\d+)?$/.test(given)) wanted = { kind: 'NUMBER', value: Number(given) };
  }
  if (!wanted && inText) wanted = { kind: 'EXACT', strength: inText.strength };

  // The name is what stands before the strength, the pack size and the price.
  let name = (inText && inText.index > 0 ? text.slice(0, inText.index) : text)
    .replace(STRENGTH_RE, ' ')
    .replace(TAIL_RE, '')
    .replace(/[,;:|]+/g, ' ')
    .trim();
  if (!/[a-zঀ-৿]/.test(name) || !splitName(name).words.length) {
    // "500mg Napa": the strength came first.
    name = text.replace(STRENGTH_RE, ' ').replace(TAIL_RE, '').trim();
  }
  const { words, numbers } = splitName(name);
  if (!words.length) return notFound;

  const index = indexOf(catalog);
  // Both spellings together: "Maxpro 20mg" is the capsule "Maxpro" and the tablet "Maxpro 20".
  const known = distinct([
    ...(index.exact.get(keyOf(name)) ?? []),
    ...(index.base.get(keyOf(words.join(' '))) ?? []),
  ]);
  if (!wanted && numbers.length) wanted = { kind: 'NUMBER', value: numbers[0]! };

  const fits = known.filter((d) => strengthFits(wanted, d.strength) && formFit(form, d) > 0);
  // "Syp" picks the syrup over the suspension of the same strength.
  const best = form ? fits.filter((d) => formFit(form, d) === 2) : fits;
  const chosen = best.length ? best : fits;
  if (chosen.length === 1) return { result: 'VERIFIED', drug: chosen[0]!, suggestions: [] };
  if (chosen.length > 1) {
    return { result: 'CHECK', drug: null, suggestions: chosen.slice(0, MAX_SUGGESTIONS) };
  }

  // The right brand, but not this strength or form: show what the brand does have.
  if (known.length) {
    const rank = (d: DgdaDrugRecord) =>
      Number(strengthFits(wanted, d.strength)) * 4 + (form ? formFit(form, d) : 0);
    return {
      result: 'CHECK',
      drug: null,
      suggestions: known.sort((x, y) => rank(y) - rank(x)).slice(0, MAX_SUGGESTIONS),
    };
  }

  const query = words.join(' ').slice(0, 60);
  const key = keyOf(query);
  if (key.length < 3 || NOT_MEDICINE_RE.test(query)) return notFound;
  // A close name that comes in this strength and form is likelier than a slightly closer one
  // that does not.
  const score = new Map<DgdaDrugRecord, number>();
  for (const c of closeNames(key, index)) {
    for (const d of index.base.get(c.key) ?? []) {
      const s =
        c.score +
        (strengthFits(wanted, d.strength) ? 0.2 : 0) +
        (form ? formFit(form, d) * 0.05 : 0);
      score.set(d, Math.max(score.get(d) ?? 0, s));
    }
  }
  if (!score.size) return notFound;
  const close = distinct([...score.keys()]).sort((x, y) => score.get(y)! - score.get(x)!);
  return { result: 'CHECK', drug: null, suggestions: close.slice(0, MAX_SUGGESTIONS) };
}

/** Is there a medicine strength in this text? */
export const hasStrength = (text: string): boolean => findStrength(clean(text)) !== null;

/** Is this text only a form ("Tab.", "Capsule")? */
export const isFormText = (text: string): boolean =>
  formOf(clean(text)) !== null && text.trim().split(/\s+/).length <= 2;

/** Bangla or Latin letters: a cell with only numbers is never a medicine name. */
export const looksLikeName = (text: string): boolean =>
  isBanglaScript(text.replace(/[০-৯]/g, '')) || /[a-z]{2}/i.test(text);
