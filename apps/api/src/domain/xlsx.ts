/**
 * The text of an .xlsx file's first sheet. A stock list needs nothing else of Excel, and this
 * reads the files that billing software writes (blank text cells, error cells, prefixed tags,
 * cells without a reference), where a stricter reader refuses the whole workbook.
 */
import { strFromU8, unzipSync } from 'fflate';

/** A medicine list unpacks to far less; more is a zip made to exhaust memory. */
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;
/** Far right of any stock list: stray cells out there must not make every row huge. */
const MAX_COLUMNS = 100;

/** Tags may carry a namespace prefix: <c> or <x:c>. */
const element = (name: string) =>
  new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, 'g');

const attribute = (attrs: string, name: string): string | undefined =>
  new RegExp(`(?:^|\\s)(?:\\w+:)?${name}="([^"]*)"`).exec(attrs)?.[1];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[String(name).toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });

/** All the <t> runs of a string, without the phonetic guides Excel adds for some languages. */
const textOf = (xml: string) =>
  [...xml.replace(element('rPh'), '').matchAll(element('t'))]
    .map((m) => decode(m[2] ?? ''))
    .join('');

/** 'B7' is column 1. */
function columnOf(ref: string | undefined): number | null {
  const letters = /^([A-Z]{1,3})\d*$/i.exec(ref ?? '')?.[1]?.toUpperCase();
  if (!letters) return null;
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

/** Throws when the file is not a readable workbook. */
export function readFirstSheet(file: Uint8Array): string[][] {
  let total = 0;
  // fflate unpacks each entry into a buffer of the size its directory states, so checking the
  // stated sizes here really does bound the memory used.
  const files = unzipSync(file, {
    filter: (f) => {
      if (
        !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/i.test(
          f.name,
        )
      ) {
        return false;
      }
      total += f.originalSize;
      if (total > MAX_UNZIPPED_BYTES) throw new Error('workbook too large');
      return true;
    },
  });
  const byName = new Map(Object.entries(files).map(([k, v]) => [k.toLowerCase(), v]));
  const read = (name: string) => {
    const data = byName.get(name.toLowerCase());
    return data ? strFromU8(data) : '';
  };

  // The first sheet as the owner sees it: the order is in workbook.xml, the file in its rels.
  const firstSheet = element('sheet').exec(read('xl/workbook.xml'))?.[1] ?? '';
  const relId = attribute(firstSheet, 'id');
  const target = [...read('xl/_rels/workbook.xml.rels').matchAll(element('Relationship'))]
    .map((m) => m[1] ?? '')
    .find((attrs) => relId && attribute(attrs, 'Id') === relId);
  const path = target ? attribute(target, 'Target')?.replace(/^\/?(?:xl\/)?/, 'xl/') : undefined;
  const sheet = read(path ?? '') || read('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('no sheet');

  const shared = [...read('xl/sharedStrings.xml').matchAll(element('si'))].map((m) =>
    textOf(m[2] ?? ''),
  );
  return [...sheet.matchAll(element('row'))].map((row) => {
    const cells: string[] = [];
    let next = 0;
    for (const c of (row[2] ?? '').matchAll(element('c'))) {
      const at = columnOf(attribute(c[1] ?? '', 'r')) ?? next;
      next = at + 1;
      if (at >= MAX_COLUMNS) continue;
      while (cells.length < at) cells.push('');
      const type = attribute(c[1] ?? '', 't');
      const body = c[2] ?? '';
      const value = decode(element('v').exec(body)?.[2] ?? '');
      cells[at] =
        type === 'inlineStr'
          ? textOf(body)
          : type === 's'
            ? (shared[Number(value)] ?? '')
            : type === 'e' // #REF! and the like
              ? ''
              : value;
    }
    return cells;
  });
}
