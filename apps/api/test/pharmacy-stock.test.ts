import { crc32 } from 'node:zlib';
import { myPharmacyResponse, stockMatchResponse, type StockMatch } from '@uposhom/shared';
import { describe, expect, it } from 'vitest';
import { STOCK_UPLOADS_PER_DAY } from '../src/domain/register.js';
import { MAX_STOCK_ROWS, parseCsv, readStockFile } from '../src/domain/stock-file.js';
import { readFirstSheet } from '../src/domain/xlsx.js';
import { domainHarness } from './domain-harness.js';
import { SUB } from './platform.js';

delete process.env['OPENROUTER_API_KEY'];

const NAPA = 'dgda-napa-500';
const SECLO = 'dgda-seclo-20';

/** An uncompressed zip. `claim` overrides the unpacked size its directory states. */
function zip(files: Record<string, string>, claim?: number): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(claim ?? data.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), common, Buffer.from(name), data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(
      Buffer.concat([Buffer.from('504b01021400', 'hex'), common, tail, Buffer.from(name)]),
    );
    locals.push(local);
    offset += local.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('504b0506', 0, 'hex');
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

function xlsx(rows: Array<Array<string | number>>, claim?: number): Buffer {
  const cell = (v: string | number, r: number, c: number) => {
    const ref = `${String.fromCharCode(65 + c)}${r + 1}`;
    return typeof v === 'number'
      ? `<c r="${ref}"><v>${v}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  };
  const ns = 'http://schemas.openxmlformats.org';
  const rel = `${ns}/officeDocument/2006/relationships`;
  return zip(
    {
      '[Content_Types].xml': `<?xml version="1.0"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
      '_rels/.rels': `<?xml version="1.0"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${rows
        .map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`)
        .join('')}</sheetData></worksheet>`,
    },
    claim,
  );
}

async function setup() {
  const h = await domainHarness();
  const customer = await h.addUser(SUB);
  const owner = await h.addUser('tel:8801744444444', {
    msisdn: '8801744444444',
    accountType: 'PHARMACY',
  });
  const upload = async (
    kind: 'import' | 'scan',
    data: Buffer | string,
    type = kind === 'scan' ? 'image/webp' : 'text/csv',
    who = owner,
  ) => {
    const b = 'uposhomtest';
    const payload = Buffer.concat([
      Buffer.from(
        `--${b}\r\nContent-Disposition: form-data; name="file"; filename="f"\r\nContent-Type: ${type}\r\n\r\n`,
      ),
      Buffer.from(data),
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    return h.api(who, 'POST', `/pharmacies/me/stock/${kind}`, payload, {
      'content-type': `multipart/form-data; boundary=${b}`,
    });
  };
  const stock = async () =>
    myPharmacyResponse
      .parse((await h.api(owner, 'GET', '/pharmacies/me')).json())
      .stock.map((s) => [s.drugId, s.status]);
  return { h, customer, owner, upload, stock };
}

const brief = (matches: StockMatch[]) =>
  matches.map((m) => [m.result, m.drug?.id ?? null, m.status]);

describe('POST /pharmacies/me/stock/import', () => {
  it('checks a CSV against the catalogue and saves nothing', async () => {
    const t = await setup();
    const csv = [
      'Shanti Pharmacy,,,',
      'SL,Medicine Name,Strength,Type,Company,Stock Qty',
      '1,Napa,500mg,Tab,"Beximco, Ltd.",120',
      '2,Seclo,20mg,Cap,Square,0',
      '3,Nappa,500mg,Tab,Beximco,5',
      '4,Zzqxv,10mg,Tab,Nobody,5',
      ',Grand Total,,,,130',
    ].join('\r\n');
    const res = await t.upload('import', `\uFEFF${csv}`);
    expect(res.statusCode).toBe(200);
    const body = stockMatchResponse.parse(res.json());
    expect(brief(body.matches)).toEqual([
      ['VERIFIED', NAPA, 'IN_STOCK'],
      ['VERIFIED', SECLO, 'OUT_OF_STOCK'],
      ['CHECK', null, 'IN_STOCK'],
      ['NOT_FOUND', null, 'IN_STOCK'],
      ['NOT_FOUND', null, 'IN_STOCK'],
    ]);
    expect(body.matches[2]!.suggestions.map((d) => d.id)).toContain(NAPA);
    expect(body.matches[0]!.input).toBe('Napa 500mg Tab');
    expect(await t.stock()).toEqual([]);
    await t.h.app.close();
  });

  it('reads an xlsx file, whatever type the phone says it is', async () => {
    const t = await setup();
    const file = xlsx([
      ['Product', 'Strength', 'Form', 'Qty'],
      ['Napa', 500, 'Tablet', 10],
      ['Seclo', '20 mg', 'Capsule', 0],
    ]);
    const res = await t.upload('import', file, 'application/octet-stream');
    expect(brief(stockMatchResponse.parse(res.json()).matches)).toEqual([
      ['VERIFIED', NAPA, 'IN_STOCK'],
      ['VERIFIED', SECLO, 'OUT_OF_STOCK'],
    ]);
    await t.h.app.close();
  });

  it('names what is wrong with a file it cannot use', async () => {
    const t = await setup();
    const messageFor = async (data: Buffer | string) => {
      const res = await t.upload('import', data);
      expect(res.statusCode).toBe(400);
      return res.json().error.message;
    };
    expect(await messageFor(Buffer.from('d0cf11e0a1b11ae1', 'hex'))).toBe('FILE_OLD_EXCEL');
    expect(await messageFor('%PDF-1.7 ...')).toBe('SPREADSHEET_TYPE');
    expect(await messageFor(zip({ 'a.txt': 'hello' }))).toBe('FILE_UNREADABLE');
    expect(await messageFor(Buffer.from('504b0304ffff', 'hex'))).toBe('FILE_UNREADABLE');
    expect(await messageFor(xlsx([['Napa 500mg Tab']], 900_000_000))).toBe('FILE_UNREADABLE');
    expect(await messageFor('1,2,3\n4,5,6')).toBe('FILE_NO_MEDICINES');
    await t.h.app.close();
  });

  it('is for Pharmacy accounts, a limited number of times a day', async () => {
    const t = await setup();
    const csv = 'Napa 500mg Tab';
    expect((await t.upload('import', csv, 'text/csv', t.customer)).statusCode).toBe(403);
    expect((await t.upload('scan', 'img', 'image/webp', t.customer)).statusCode).toBe(403);
    for (let i = 0; i < STOCK_UPLOADS_PER_DAY; i++) {
      expect((await t.upload('import', csv)).statusCode).toBe(200);
    }
    const over = await t.upload('import', csv);
    expect(over.statusCode).toBe(429);
    expect(over.json().error).toMatchObject({ code: 'RATE_LIMITED', message: 'STOCK_UPLOADS' });
    // Photos have their own count.
    expect((await t.upload('scan', 'img')).statusCode).toBe(200);
    await t.h.app.close();
  });
});

describe('POST /pharmacies/me/stock/scan', () => {
  it('checks what was read from the photo and saves nothing', async () => {
    const t = await setup();
    const body = stockMatchResponse.parse((await t.upload('scan', 'img')).json());
    expect(body.matches.map((m) => m.result)).toEqual([
      'VERIFIED',
      'VERIFIED',
      'CHECK',
      'NOT_FOUND',
    ]);
    expect(await t.stock()).toEqual([]);
    expect((await t.upload('scan', '%PDF', 'application/pdf')).json().error.message).toBe(
      'FILE_TYPE',
    );
    await t.h.app.close();
  });
});

describe('PUT /pharmacies/me/stock', () => {
  it('adds and updates the reviewed medicines and leaves the rest alone', async () => {
    const t = await setup();
    await t.h.api(t.owner, 'PUT', '/pharmacies/me/stock/dgda-napa-extend', { status: 'IN_STOCK' });
    await t.h.api(t.owner, 'PUT', `/pharmacies/me/stock/${NAPA}`, { status: 'OUT_OF_STOCK' });
    const res = await t.h.api(t.owner, 'PUT', '/pharmacies/me/stock', {
      items: [
        { drugId: NAPA, status: 'OUT_OF_STOCK' },
        { drugId: NAPA, status: 'IN_STOCK' },
        { drugId: SECLO, status: 'OUT_OF_STOCK' },
      ],
    });
    expect(res.json()).toEqual({ saved: 2 });
    expect(await t.stock()).toEqual([
      [NAPA, 'IN_STOCK'],
      ['dgda-napa-extend', 'IN_STOCK'],
      [SECLO, 'OUT_OF_STOCK'],
    ]);
    await t.h.app.close();
  });

  it('saves nothing when one id is not a medicine, and refuses customers and empty lists', async () => {
    const t = await setup();
    const put = (items: object[], who = t.owner) =>
      t.h.api(who, 'PUT', '/pharmacies/me/stock', { items });
    const bad = await put([
      { drugId: NAPA, status: 'IN_STOCK' },
      { drugId: 'made-up', status: 'IN_STOCK' },
    ]);
    expect(bad.statusCode).toBe(404);
    expect(bad.json().error.details).toEqual({ drugIds: ['made-up'] });
    expect(await t.stock()).toEqual([]);
    expect((await put([])).statusCode).toBe(400);
    expect((await put([{ drugId: NAPA, status: 'IN_STOCK' }], t.customer)).statusCode).toBe(403);
    await t.h.app.close();
  });
});

describe('readFirstSheet', () => {
  const book = (sheet: string, extra: Record<string, string> = {}) =>
    readFirstSheet(zip({ 'xl/worksheets/sheet1.xml': sheet, ...extra }));

  it('reads shared, rich, inline, blank, error and unplaced cells, with or without prefixes', () => {
    expect(
      book(
        '<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1" t="s"><x:v>1</x:v></x:c></x:row>' +
          '<x:row><x:c t="inlineStr"></x:c><x:c t="e"><x:v>#REF!</x:v></x:c><x:c t="str"><x:v>A &amp; B</x:v></x:c><x:c/><x:c><x:v>20</x:v></x:c></x:row></x:sheetData></x:worksheet>',
        {
          'xl/sharedStrings.xml':
            '<sst><si><t xml:space="preserve">Napa </t></si><si><r><t>Sec</t></r><r><t>lo</t></r><rPh><t>no</t></rPh></si></sst>',
        },
      ),
    ).toEqual([
      ['Napa ', '', 'Seclo'],
      ['', '', 'A & B', '', '20'],
    ]);
  });

  it('opens the sheet that comes first in the workbook, not the first file', () => {
    expect(
      book('<worksheet><row><c t="str"><v>second</v></c></row></worksheet>', {
        'xl/workbook.xml':
          '<workbook><sheets><sheet name="Stock" sheetId="2" r:id="rId7"/><sheet name="Old" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':
          '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId7"/></Relationships>',
        'xl/worksheets/sheet2.xml': '<worksheet><row><c t="str"><v>first</v></c></row></worksheet>',
      }),
    ).toEqual([['first']]);
  });
});

describe('readStockFile', () => {
  const read = (csv: string) => readStockFile(Buffer.from(csv));

  it('works without a header row, and in Bangla', async () => {
    expect((await read('1,Napa,500mg,Tab\n2,Seclo,20mg,Cap')).lines).toEqual([
      { text: 'Napa', strength: '500mg', form: 'Tab', status: 'IN_STOCK' },
      { text: 'Seclo', strength: '20mg', form: 'Cap', status: 'IN_STOCK' },
    ]);
    expect((await read('Napa 500mg Tab\nSeclo 20 cap')).lines.map((l) => l.text)).toEqual([
      'Napa 500mg Tab',
      'Seclo 20 cap',
    ]);
    expect((await read('ওষুধের নাম;পরিমাণ\nনাপা ৫০০;০\nসেকলো ২০;১২')).lines).toEqual([
      expect.objectContaining({ text: 'নাপা ৫০০', status: 'OUT_OF_STOCK' }),
      expect.objectContaining({ text: 'সেকলো ২০', status: 'IN_STOCK' }),
    ]);
  });

  it('picks the brand column over generic and company names, and not a stock value', async () => {
    const { lines } = await read(
      'Generic Name,Company Name,Brand Name,Stock Value,Stock\nParacetamol,Beximco,Napa 500,0,7',
    );
    expect(lines).toEqual([expect.objectContaining({ text: 'Napa 500', status: 'IN_STOCK' })]);
  });

  it('merges repeated rows: in stock when any batch is', async () => {
    const { lines } = await read('Medicine,Qty\nNapa 500,0\nnapa 500,8\nSeclo 20,0');
    expect(lines.map((l) => [l.text, l.status])).toEqual([
      ['Napa 500', 'IN_STOCK'],
      ['Seclo 20', 'OUT_OF_STOCK'],
    ]);
  });

  it('says when the file has more rows than one upload takes', async () => {
    const many = Array.from({ length: MAX_STOCK_ROWS + 5 }, (_, i) => `Medicine no ${i} tab`);
    const r = await read(['Item', ...many].join('\n'));
    expect(r.lines).toHaveLength(MAX_STOCK_ROWS);
    expect(r.truncated).toBe(true);
  });

  it('parses quoted CSV fields', () => {
    expect(parseCsv('a,"b, ""c""\nd"\r\ne,f')).toEqual([
      ['a', 'b, "c"\nd'],
      ['e', 'f'],
    ]);
  });
});
