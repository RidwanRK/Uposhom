/**
 * Reads a pharmacy's stock spreadsheet (.xlsx or CSV) into lines for the catalogue check. It only
 * finds the rows and columns; `matchStockLine` decides which medicine each line is.
 */
import { hasStrength, isFormText, looksLikeName } from '@uposhom/ai';
import type { StockStatus } from '@uposhom/shared';
import { DomainError } from './errors.js';
import { readFirstSheet } from './xlsx.js';

export const MAX_STOCK_ROWS = 2000;

export interface StockFileLine {
  text: string;
  strength?: string | undefined;
  form?: string | undefined;
  status: StockStatus;
}

const fail = (message: string) => new DomainError('INVALID_INPUT', 400, { message });

// ---------------------------------------------------------------- file to rows

function decodeText(buffer: Buffer): string {
  // Excel's "Unicode Text" is UTF-16 with a byte order mark; everything else is read as UTF-8.
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString('utf16le');
  return buffer.toString('utf8').replace(/^\uFEFF/, '');
}

/** CSV with quoted fields; the separator is whichever of , ; and tab the first lines use most. */
export function parseCsv(text: string): string[][] {
  const head = text.split(/\r?\n/, 5).join('\n');
  const count = (sep: string) => head.split(sep).length;
  const sep = [',', ';', '\t'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** The type is read from the content: phones often send a spreadsheet with the wrong MIME type. */
function readRows(buffer: Buffer): string[][] {
  const magic = buffer.subarray(0, 4).toString('hex');
  if (magic === 'd0cf11e0') throw fail('FILE_OLD_EXCEL'); // .xls, or a password-protected .xlsx
  if (magic === '504b0304') {
    try {
      return readFirstSheet(buffer);
    } catch {
      throw fail('FILE_UNREADABLE');
    }
  }
  const text = decodeText(buffer);
  if (text.includes('\0') || text.startsWith('%PDF')) throw fail('SPREADSHEET_TYPE');
  return parseCsv(text);
}

// ---------------------------------------------------------------- rows to lines

const NAME_HEADERS = [
  /\bbrand\b|ব্র্যান্ড/i,
  /\b(medicine|drug|product|item)s?\b|ওষুধ|ঔষধ|পণ্য/i,
  /^(name|description|particulars|নাম|বিবরণ)$/i,
];
const NOT_NAME_HEADER =
  /generic|company|manufactur|supplier|customer|code|price|rate|type|form|strength|qty|quantity|stock|\b(id|no)\b|জেনেরিক|কোম্পানি|দাম|মূল্য|পরিমাণ/i;
const STRENGTH_HEADER = /strength|\bpower\b|\bdose\b|শক্তি|মাত্রা/i;
const FORM_HEADER = /\bform\b|\btype\b|dosage form|ধরন/i;
const STOCK_HEADER = /\bqty\b|quantity|\bstock\b|balance|available|on hand|পরিমাণ|স্টক|মজুদ/i;
/** "Stock value" and "Available from" are not how many there are. */
const NOT_STOCK_HEADER = /value|price|amount|date|from|\bid\b|মূল্য/i;

interface Columns {
  name: number;
  strength: number;
  form: number;
  stock: number;
}

function headerColumns(row: string[]): Columns | null {
  const isHeader = (c: string) => c !== '' && c.length <= 40 && !/[0-9০-৯]/.test(c);
  const find = (re: RegExp, not?: RegExp) =>
    row.findIndex((c) => isHeader(c) && re.test(c) && !not?.test(c));
  const name = NAME_HEADERS.map((re) => find(re, NOT_NAME_HEADER)).find((i) => i >= 0) ?? -1;
  if (name < 0) return null;
  const column = (re: RegExp, not?: RegExp) => {
    const i = find(re, not);
    return i === name ? -1 : i;
  };
  return {
    name,
    strength: column(STRENGTH_HEADER),
    form: column(FORM_HEADER),
    stock: column(STOCK_HEADER, NOT_STOCK_HEADER),
  };
}

/** Without a header row: the column that mostly holds names, and those of strengths and forms. */
function guessColumns(rows: string[][]): Columns | null {
  const sample = rows.slice(0, 50);
  const width = Math.max(0, ...sample.map((r) => r.length));
  const mostly = (i: number, test: (c: string) => boolean) => {
    const cells = sample.map((r) => r[i] ?? '').filter(Boolean);
    return cells.length >= sample.length / 2 && cells.filter(test).length > cells.length / 2;
  };
  const columns = Array.from({ length: width }, (_, i) => i);
  const onlyStrength = (c: string) => hasStrength(c) && /^[\s(]*\d/.test(c);
  const name = columns.find((i) =>
    mostly(i, (c) => looksLikeName(c) && !onlyStrength(c) && !isFormText(c)),
  );
  if (name === undefined) return null;
  const other = (test: (c: string) => boolean) =>
    columns.find((i) => i !== name && mostly(i, test)) ?? -1;
  // A column of bare numbers could be a price or a code, so quantities need a header.
  return { name, strength: other(onlyStrength), form: other(isFormText), stock: -1 };
}

function statusOf(cell: string): StockStatus {
  const c = cell
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - '০'.charCodeAt(0)))
    .replace(/,/g, '')
    .trim()
    .toLowerCase();
  const n = /^-?\d+(?:\.\d+)?/.exec(c);
  if (n) return Number(n[0]) > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK';
  return /^(no|n|false|nil|none|out|out of stock|না|নেই|নাই)$/.test(c)
    ? 'OUT_OF_STOCK'
    : 'IN_STOCK';
}

/** Every medicine line of the file, each once, at most MAX_STOCK_ROWS. */
export function readStockFile(buffer: Buffer): { lines: StockFileLine[]; truncated: boolean } {
  const rows = readRows(buffer)
    .map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim()))
    .filter((r) => r.some(Boolean));

  // The shop's name and address often come above the header.
  let columns: Columns | null = null;
  let first = 0;
  for (let i = 0; i < Math.min(rows.length, 15) && !columns; i++) {
    columns = headerColumns(rows[i]!);
    if (columns) first = i + 1;
  }
  columns ??= guessColumns(rows);
  if (!columns) throw fail('FILE_NO_MEDICINES');

  const lines = new Map<string, StockFileLine>();
  let truncated = false;
  for (const r of rows.slice(first)) {
    const text = (r[columns.name] ?? '').slice(0, 200);
    if (!looksLikeName(text)) continue;
    const at = (i: number) => (i >= 0 ? (r[i] ?? '').slice(0, 60) : '') || undefined;
    const strength = at(columns.strength);
    const form = at(columns.form);
    const status = columns.stock >= 0 ? statusOf(r[columns.stock] ?? '') : 'IN_STOCK';
    const key = [text, strength, form].join('|').toLowerCase();
    const same = lines.get(key);
    // The same medicine on two rows (two batches): in stock when either is.
    if (same) {
      if (status === 'IN_STOCK') same.status = status;
    } else if (lines.size >= MAX_STOCK_ROWS) truncated = true;
    else lines.set(key, { text, strength, form, status });
  }
  if (!lines.size) throw fail('FILE_NO_MEDICINES');
  return { lines: [...lines.values()], truncated };
}
