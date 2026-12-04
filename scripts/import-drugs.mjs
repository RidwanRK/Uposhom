#!/usr/bin/env node
/**
 * Builds data/dgda-drugs.json (the catalogue the API loads) from the raw medicine dataset
 * (data/raw/medicine.csv), with the hand-curated entries in data/drug-overrides.json merged on top.
 *
 * Curated entries keep their id, Bangla name, aliases, therapeutic class and verified flag; the
 * dataset supplies generic, strength, form, manufacturer and price where it has the same brand.
 * Curated entries the dataset lacks are kept as they are.
 *
 * Also writes the small subset the mobile mock API bundles (apps/mobile/src/api/mock/drugs.generated.json).
 *
 *   pnpm drugs:import
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'data/raw/medicine.csv');
const OVERRIDES = path.join(root, 'data/drug-overrides.json');
const DRUG_INFO = path.join(root, 'data/drug-info.json');
const OUT = path.join(root, 'data/dgda-drugs.json');
const MOCK_OUT = path.join(root, 'apps/mobile/src/api/mock/drugs.generated.json');
const SOURCE = 'MedEx dataset';
const MOCK_TOP_GENERICS = 40;
const MOCK_PER_GENERIC = 4;

/** RFC 4180 CSV: quoted fields may hold commas and "" escapes. The file has no line breaks in fields. */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

const squash = (s) => s.replace(/\s+/g, '').toLowerCase();
const key = (name, strength, form) => `${squash(name)}|${squash(strength)}|${squash(form)}`;
const brandStrength = (name, strength) => `${squash(name)}|${squash(strength)}`;

/** First `<label>: ৳ <n>` in the package column: unit price for solids, container price otherwise. */
function parsePrice(pkg) {
  const m = /৳\s*([\d,]+(?:\.\d+)?)/.exec(pkg);
  return m ? Number(m[1].replace(/,/g, '')) : 0;
}

// ---- read inputs
let text = fs.readFileSync(SRC, 'utf-8');
if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // byte-order mark
const lines = text.split(/\r?\n/).filter(Boolean);
const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
const col = (name) => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`medicine.csv has no "${name}" column (has: ${header.join(', ')})`);
  return i;
};
const C = {
  id: col('brand id'),
  name: col('brand name'),
  type: col('type'),
  form: col('dosage form'),
  generic: col('generic'),
  strength: col('strength'),
  manufacturer: col('manufacturer'),
  pkg: col('package container'),
};

const overrides = JSON.parse(fs.readFileSync(OVERRIDES, 'utf-8'));
const drugInfo = JSON.parse(fs.readFileSync(DRUG_INFO, 'utf-8'));

const classByGeneric = new Map();
for (const d of [...drugInfo, ...overrides]) {
  if (d.therapeuticClass) classByGeneric.set(d.generic.trim().toLowerCase(), d.therapeuticClass);
}
const genericBnByGeneric = new Map();
for (const d of [...drugInfo, ...overrides]) {
  if (d.genericBn) genericBnByGeneric.set(d.generic.trim().toLowerCase(), d.genericBn);
}

// ---- convert
const stats = { read: 0, herbal: 0, empty: 0, overridden: 0, overrideOnly: 0, priceUnknown: 0 };
const records = [];
for (const line of lines.slice(1)) {
  const f = parseCsvLine(line);
  stats.read++;
  if (f[C.type].trim().toLowerCase() !== 'allopathic') {
    stats.herbal++;
    continue;
  }
  const nameEn = f[C.name].trim();
  const generic = f[C.generic].trim();
  if (!nameEn || !generic) {
    stats.empty++;
    continue;
  }
  const strength = f[C.strength].trim().replace(/\s+/g, '');
  const indicativePrice = parsePrice(f[C.pkg]);
  if (!indicativePrice) stats.priceUnknown++;
  const firstNumber = /\d+(?:\.\d+)?/.exec(strength)?.[0];
  const genericKey = generic.toLowerCase();
  records.push({
    id: `dgda-mx-${f[C.id].trim()}`,
    nameEn,
    nameBn: nameEn,
    generic,
    ...(genericBnByGeneric.has(genericKey)
      ? { genericBn: genericBnByGeneric.get(genericKey) }
      : {}),
    therapeuticClass: classByGeneric.get(genericKey) ?? 'unclassified',
    strength,
    form: f[C.form].trim(),
    manufacturer: f[C.manufacturer].trim(),
    indicativePrice,
    bnAliases: firstNumber ? [`${nameEn} ${firstNumber}`] : [],
    verified: false,
    source: SOURCE,
  });
}

// ---- merge curated overrides
const byKey = new Map(records.map((r, i) => [key(r.nameEn, r.strength, r.form), i]));
const byBrandStrength = new Map();
records.forEach((r, i) => {
  const k = brandStrength(r.nameEn, r.strength);
  if (!byBrandStrength.has(k)) byBrandStrength.set(k, []);
  byBrandStrength.get(k).push(i);
});
const taken = new Set();
const extra = [];
const SOLID = /^(tablet|capsule)/;
/** Curated names often carry the strength or form ("Seclo 20", "Napa Syrup"); the dataset's do not. */
function baseName(o) {
  const formWord = o.form.split(/\s+/)[0].toLowerCase();
  const words = o.nameEn.trim().split(/\s+/);
  while (
    words.length > 1 &&
    (/^\d/.test(words.at(-1)) || words.at(-1).toLowerCase() === formWord)
  ) {
    words.pop();
  }
  return words.join(' ');
}
function findRow(o) {
  const form = squash(o.form);
  for (const name of new Set([o.nameEn, baseName(o)])) {
    const exact = byKey.get(key(name, o.strength, o.form));
    if (exact !== undefined && !taken.has(exact)) return exact;
    const same = (byBrandStrength.get(brandStrength(name, o.strength)) ?? []).filter(
      (i) => !taken.has(i),
    );
    // Form written more precisely in the dataset: "Capsule (Delayed Release)", "Tablet (Enteric Coated)".
    const prefixed = same.find((i) => squash(records[i].form).startsWith(form));
    if (prefixed !== undefined) return prefixed;
    // Curated solid form that the dataset files under the other solid form (one candidate only).
    if (SOLID.test(form)) {
      const solids = same.filter((i) => SOLID.test(squash(records[i].form)));
      if (solids.length === 1) return solids[0];
    }
  }
  return undefined;
}
for (const o of overrides) {
  const idx = findRow(o);
  if (idx === undefined) {
    extra.push(o);
    stats.overrideOnly++;
    continue;
  }
  const r = records[idx];
  taken.add(idx);
  stats.overridden++;
  records[idx] = {
    ...o,
    generic: r.generic,
    strength: r.strength,
    form: r.form,
    manufacturer: r.manufacturer,
    indicativePrice: r.indicativePrice || o.indicativePrice,
  };
}
const catalog = [...records, ...extra];

// ---- therapeutic class for dataset generics the curated files name differently
// ("Amlodipine Besilate" vs "Amlodipine"): learn from matched entries, then fall back to a word prefix.
for (const d of catalog) {
  if (d.verified) classByGeneric.set(d.generic.toLowerCase(), d.therapeuticClass);
}
const knownGenerics = [...classByGeneric.keys()].sort((a, b) => b.length - a.length);
for (const d of catalog) {
  if (d.therapeuticClass !== 'unclassified') continue;
  const g = d.generic.toLowerCase();
  const exact = classByGeneric.get(g);
  const prefix = exact
    ? undefined
    : knownGenerics.find((k) => g.startsWith(`${k} `) || g.startsWith(`${k} (`));
  const cls = exact ?? (prefix && classByGeneric.get(prefix));
  if (cls) d.therapeuticClass = cls;
}

const ids = new Set();
for (const d of catalog) {
  if (ids.has(d.id)) throw new Error(`duplicate id ${d.id}`);
  ids.add(d.id);
}

fs.writeFileSync(OUT, JSON.stringify(catalog) + '\n');

// ---- mobile mock subset: curated entries, plus a few priced solid-form brands of the most common generics
const curated = catalog.filter((d) => d.verified);
const inMock = new Set(curated.map((d) => d.id));
const genericCounts = new Map();
for (const d of catalog) genericCounts.set(d.generic, (genericCounts.get(d.generic) ?? 0) + 1);
const topGenerics = [...genericCounts.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, MOCK_TOP_GENERICS)
  .map(([g]) => g);
const sample = [];
for (const g of topGenerics) {
  sample.push(
    ...catalog
      .filter(
        (d) =>
          d.generic === g &&
          !inMock.has(d.id) &&
          d.indicativePrice > 0 &&
          /^(tablet|capsule)/i.test(d.form),
      )
      .slice(0, MOCK_PER_GENERIC),
  );
}
const mock = [...curated, ...sample].map((d) => ({
  id: d.id,
  nameEn: d.nameEn,
  nameBn: d.nameBn,
  generic: d.generic,
  strength: d.strength,
  form: d.form,
  manufacturer: d.manufacturer,
  indicativePrice: d.indicativePrice,
  bnAliases: d.bnAliases,
}));
fs.writeFileSync(MOCK_OUT, JSON.stringify(mock) + '\n');

const unclassified = new Set(
  catalog.filter((d) => d.therapeuticClass === 'unclassified').map((d) => d.generic),
);
console.log(`rows read            ${stats.read}`);
console.log(`skipped herbal       ${stats.herbal}`);
console.log(`skipped empty        ${stats.empty}`);
console.log(`price unknown (0)    ${stats.priceUnknown}`);
console.log(`curated, matched     ${stats.overridden}`);
console.log(`curated, kept as-is  ${stats.overrideOnly}`);
console.log(`catalogue total      ${catalog.length}  -> ${path.relative(root, OUT)}`);
console.log(`unclassified generics ${unclassified.size} of ${genericCounts.size}`);
console.log(`mock subset          ${mock.length}  -> ${path.relative(root, MOCK_OUT)}`);
