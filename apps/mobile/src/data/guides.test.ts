import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bn } from '../i18n/bn';
import { en } from '../i18n/en';
import { GUIDES, mainGuideFor, stepsOf, type GuideId } from './guides';

const root = join(__dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return e.name.endsWith('.tsx') ? [readFileSync(path, 'utf8')] : [];
  });
}

const code = [...sources(join(root, 'app')), ...sources(join(root, 'src'))].join('\n');
const ids = Object.keys(GUIDES) as GuideId[];

const text = (dictionary: unknown, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], dictionary);

describe('the button guides', () => {
  it('only point at buttons the app marks', () => {
    const marked = (id: string) =>
      // The tab bar names its tabs from their routes.
      id.startsWith('tab.')
        ? code.includes(`name="${id.slice(4)}"`)
        : new RegExp(`(id|tour)(=|: )["']${id.replace('.', '\\.')}["']`).test(code);
    const missing = ids.flatMap((g) => stepsOf(g).map((s) => s.at)).filter((id) => !marked(id));
    expect(missing).toEqual([]);
  });

  it('are all opened by a screen', () => {
    const mains = ['family', 'member', 'pharmacy'];
    const unused = ids.filter(
      (g) => !mains.includes(g) && !new RegExp(`useGuide\\(\\s*'${g}'`).test(code),
    );
    expect(unused).toEqual([]);
  });

  it('say something in both languages, with nothing left to fill in', () => {
    for (const step of ids.flatMap((g) => stepsOf(g)))
      for (const dictionary of [bn, en])
        for (const key of [step.title, step.body]) {
          const s = text(dictionary, key);
          expect(s, key).toBeTypeOf('string');
          expect(s, key).not.toMatch(/\{\{|^$/);
        }
  });

  it('give each kind of account its own', () => {
    expect(mainGuideFor('FAMILY_ADMIN')).toBe('family');
    expect(mainGuideFor('FAMILY_MEMBER')).toBe('member');
    expect(mainGuideFor('PHARMACY_OWNER')).toBe('pharmacy');
    expect(mainGuideFor(undefined)).toBe('family');
  });

  it('move into the ☰ panel only through a step that opens it', () => {
    for (const g of ids)
      stepsOf(g).forEach((s, i, all) => {
        if (s.inMenu) expect(all[i - 1]?.inMenu || all[i - 1]?.press, `${g} ${s.at}`).toBe(true);
      });
  });
});
