import { describe, expect, it } from 'vitest';
import {
  myPharmacyResponse,
  orderQuoteResponse,
  pharmaciesResponse,
  setStockManyResponse,
  stockMatchResponse,
} from '@uposhom/shared';
import { mockRequest } from './server';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const call = async (
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  query: Record<string, string | number> = {},
  csv?: string,
) => {
  const upload =
    csv === undefined
      ? undefined
      : {
          field: 'file',
          file: {
            uri: `data:text/csv,${encodeURIComponent(csv)}`,
            name: 'stock.csv',
            type: 'text/csv',
          },
        };
  const res = await mockRequest({
    method,
    path,
    query,
    body,
    token,
    ...(upload ? { upload } : {}),
  });
  return { status: res.status, json: res.json as Json };
};

async function pharmacy(email: string) {
  const form = { email, accountType: 'PHARMACY', name: 'Shop', password: 'password1' };
  await call('POST', '/auth/signup/request', null, form);
  return (await call('POST', '/auth/signup/verify', null, { ...form, otp: '123456' })).json
    .token as string;
}

const HOME = { lat: 23.75, lng: 90.37 };

// The mock keeps every account for the whole file, so the order of these steps matters.
describe('mock stock upload and the ordering rule', () => {
  it('checks a file, saves only the reviewed medicines, and lists stores by real stock', async () => {
    const shop = await pharmacy('upload-shop@example.com');
    const family = (
      await call('POST', '/auth/login', null, { email: 'upload-buyer@example.com', password: 'x' })
    ).json.token as string;

    const csv = 'Medicine,Strength,Qty\nSeclo,20mg,0\nLosectil,20mg,5\nZzqxv,10mg,1';
    const checked = stockMatchResponse.parse(
      (await call('POST', '/pharmacies/me/stock/import', shop, undefined, {}, csv)).json,
    );
    expect(checked.matches.map((m) => [m.result, m.drug?.id ?? null, m.status])).toEqual([
      ['VERIFIED', 'd_seclo20', 'OUT_OF_STOCK'],
      ['VERIFIED', 'd_losectil20', 'IN_STOCK'],
      ['NOT_FOUND', null, 'IN_STOCK'],
    ]);
    const statusOf = async (id: string) =>
      myPharmacyResponse
        .parse((await call('GET', '/pharmacies/me', shop)).json)
        .stock.find((s) => s.drugId === id)?.status;
    expect(await statusOf('d_seclo20')).toBe('IN_STOCK'); // nothing saved yet

    const search = async (drugId: string) =>
      pharmaciesResponse.parse(
        (await call('GET', '/pharmacies', family, undefined, { drugId })).json,
      ).pharmacies;
    const quote = async (drugId: string) =>
      orderQuoteResponse.parse(
        (
          await call('POST', '/orders/quote', family, {
            items: [{ drugId, qty: 10 }],
            fulfilment: 'DELIVERY',
            ...HOME,
          })
        ).json,
      ).stores;
    const before = await quote('d_seclo20');
    expect(before).toHaveLength(1);

    const saved = await call('PUT', '/pharmacies/me/stock', shop, {
      items: checked.matches.flatMap((m) =>
        m.drug ? [{ drugId: m.drug.id, status: m.status }] : [],
      ),
    });
    expect(setStockManyResponse.parse(saved.json)).toEqual({ saved: 2 });

    // Out of stock: gone from the search and the store picker, and an old screen cannot order.
    expect(await search('d_seclo20')).toEqual([]);
    expect(await quote('d_seclo20')).toEqual([]);
    expect(await quote('d_losectil20')).toHaveLength(1);
    const order = await call('POST', '/orders', family, {
      pharmacyId: before[0]!.pharmacyId,
      items: [{ drugId: 'd_seclo20', qty: 10 }],
      fulfilment: 'PICKUP',
      contactName: 'Rahim',
      contactPhone: '01712345678',
    });
    expect(order.json.error).toMatchObject({ code: 'INVALID_INPUT', message: 'NOT_IN_STOCK' });
  });

  it('a scan shows every kind of result; unknown ids and customers are refused', async () => {
    const shop = await pharmacy('scan-shop@example.com');
    const scan = stockMatchResponse.parse(
      (await call('POST', '/pharmacies/me/stock/scan', shop)).json,
    );
    expect(scan.matches.map((m) => m.result)).toEqual([
      'VERIFIED',
      'VERIFIED',
      'CHECK',
      'NOT_FOUND',
    ]);
    const put = (token: string, drugId: string) =>
      call('PUT', '/pharmacies/me/stock', token, { items: [{ drugId, status: 'IN_STOCK' }] });
    expect((await put(shop, 'made-up')).status).toBe(404);
    const family = (
      await call('POST', '/auth/login', null, { email: 'scan-buyer@example.com', password: 'x' })
    ).json.token as string;
    expect((await put(family, 'd_seclo20')).status).toBe(403);
  });
});
