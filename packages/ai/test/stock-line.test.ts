import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDgdaCatalog } from '../src/matching/brand-matcher.js';
import { matchStockLine } from '../src/matching/stock-line.js';
import { extractStockLines, normalizeStockListPayload } from '../src/vision/stock-list.js';

const run = (text: string, strength?: string, form?: string) => {
  const m = matchStockLine({ text, strength, form });
  return { result: m.result, id: m.drug?.id ?? null, suggestions: m.suggestions.map((d) => d.id) };
};

describe('matchStockLine: verified', () => {
  it.each([
    ['Napa 500mg Tab 10x10', 'dgda-napa-500'],
    ['1. Tab. Napa 500 mg 50 pcs ৳60.00', 'dgda-napa-500'],
    ['NAPA TABLET 500MG', 'dgda-napa-500'],
    ['Napa 500 tab', 'dgda-napa-500'],
    ['Napa Extend 665mg', 'dgda-napa-extend'],
    ['Napa-Extra 500mg+65mg', 'dgda-mx-10592'],
    ['Napa Extra 500/65 mg tab', 'dgda-mx-10592'],
    ['Seclo 20 cap', 'dgda-seclo-20'],
    ['Seclo 20mg capsule x 100', 'dgda-seclo-20'],
    ['Napa syp 120mg/5ml 60ml', 'dgda-napa-syp'],
    ['Maxpro 20mg tab', 'dgda-maxpro-20'],
    ['Maxpro 20mg cap', 'dgda-mx-2078'],
    ['Moxaclav 625mg', 'dgda-moxaclav-625'],
    ['Moxaclav 375 tab', 'dgda-mx-924'],
    ['Losectil 40mg inj', 'dgda-mx-1832'],
    ['নাপা ৫০০ মি.গ্রা. ট্যাবলেট', 'dgda-napa-500'],
    ['নাপা এক্সটেন্ড ৬৬৫', 'dgda-napa-extend'],
  ])('%s', (text, id) => {
    expect(run(text)).toMatchObject({ result: 'VERIFIED', id });
  });

  it('uses separate strength and form columns', () => {
    expect(run('Napa', '500', 'Tab')).toMatchObject({ result: 'VERIFIED', id: 'dgda-napa-500' });
    expect(run('Seclo', '20 mg', 'Capsule')).toMatchObject({ id: 'dgda-seclo-20' });
  });
});

describe('matchStockLine: the pharmacy has to check', () => {
  it.each([
    ['a strength the brand does not have', 'Napa 300mg tab', 'dgda-napa-500'],
    ['no strength', 'Seclo', 'dgda-seclo-20'],
    ['a misspelled name', 'Nappa 500mg', 'dgda-napa-500'],
    ['a wrong first letter', 'Mapa 500mg tab', 'dgda-napa-500'],
    ['swapped letters', 'Selco 20mg', 'dgda-seclo-20'],
    ['a Bangla misspelling', 'নাপপা ৫০০', 'dgda-napa-500'],
    ['a number that may be a quantity', 'Napa 10', 'dgda-napa-500'],
    ['the same strength in two forms', 'Napa 500mg', 'dgda-napa-500'],
    ['a capsule and a tablet of one strength', 'Maxpro 20mg', 'dgda-maxpro-20'],
    ['a dose without its volume', 'Napa 120mg syrup', 'dgda-napa-syp'],
    ['a form the brand does not have', 'Napa Extend 665mg syrup', 'dgda-napa-extend'],
  ])('%s: %s', (_why, text, suggested) => {
    const m = run(text);
    expect(m).toMatchObject({ result: 'CHECK', id: null });
    expect(m.suggestions).toContain(suggested);
    expect(m.suggestions.length).toBeLessThanOrEqual(5);
  });
});

describe('matchStockLine: not a medicine we know', () => {
  it.each([
    'Grand Total 12,500.00',
    'মোট ১২০০',
    'Address: 12 Mirpur Road',
    '12345',
    '',
    'Zzqxv 10mg',
  ])('%s', (text) =>
    expect(run(text)).toMatchObject({ result: 'NOT_FOUND', id: null, suggestions: [] }),
  );
});

describe('matchStockLine over the whole catalogue', () => {
  it('never verifies a medicine as another one', () => {
    const wrong: string[] = [];
    let verified = 0;
    for (const d of loadDgdaCatalog()) {
      const m = matchStockLine({ text: d.nameEn, strength: d.strength, form: d.form });
      if (m.result !== 'VERIFIED') continue;
      verified++;
      if (m.drug!.generic !== d.generic)
        wrong.push(
          `${d.id} ${d.nameEn} ${d.strength} -> ${m.drug!.id} ${m.drug!.nameEn} ${m.drug!.strength}`,
        );
    }
    expect(wrong).toEqual([]);
    expect(verified / loadDgdaCatalog().length).toBeGreaterThan(0.85);
  });
});

describe('matchStockLine speed', () => {
  it('checks a full upload of unknown names without blocking the server for long', () => {
    const lines = loadDgdaCatalog().slice(0, 2000);
    matchStockLine({ text: 'Napa 500mg' }); // builds the index
    const start = performance.now();
    for (const d of lines) matchStockLine({ text: `${d.nameEn.slice(0, -1)}xq` });
    // A quarter of a second on a laptop; scanning the whole catalogue per line took 28.
    expect(performance.now() - start).toBeLessThan(10_000);
  }, 60_000);
});

describe('extractStockLines without an API key', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('gives sample lines in development, and fails in production', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('NODE_ENV', 'test');
    expect((await extractStockLines('data:image/png;base64,AA')).length).toBeGreaterThan(0);
    vi.stubEnv('NODE_ENV', 'production');
    await expect(extractStockLines('data:image/png;base64,AA')).rejects.toThrow();
  });
});

describe('normalizeStockListPayload', () => {
  it('keeps readable lines and drops nulls and stray rows', () => {
    expect(
      normalizeStockListPayload({
        lines: [{ name: ' Napa ', strength: null, form: 'Tab' }, { name: '' }, null, 'Seclo 20', 7],
      }),
    ).toEqual([{ name: 'Napa', form: 'Tab' }, { name: 'Seclo 20' }]);
    expect(() => normalizeStockListPayload({ items: [] })).toThrow();
  });
});
