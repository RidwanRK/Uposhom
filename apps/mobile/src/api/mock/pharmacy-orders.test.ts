import { describe, expect, it } from 'vitest';
import { pharmacyDashboard, pharmacyOrder, pharmacyOrdersResponse } from '@uposhom/shared';
import { mockRequest } from './server';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const call = async (
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  query: Record<string, string | number> = {},
) => {
  const res = await mockRequest({ method, path, query, body, token });
  return { status: res.status, json: res.json as Json };
};

async function pharmacyToken(email: string): Promise<string> {
  const form = { email, accountType: 'PHARMACY', name: 'Shanti', password: 'password1' };
  await call('POST', '/auth/signup/request', null, form);
  const done = await call('POST', '/auth/signup/verify', null, { ...form, otp: '123456' });
  return done.json.token as string;
}

describe('mock pharmacy orders', () => {
  it('a new pharmacy has sample orders it can take from new to delivered', async () => {
    const token = await pharmacyToken('orders-shop@example.com');
    const list = pharmacyOrdersResponse.parse(
      (await call('GET', '/pharmacies/me/orders', token)).json,
    );
    expect(list.orders.map((o) => o.status)).toEqual([
      'REQUESTED',
      'REQUESTED',
      'ACCEPTED',
      'DELIVERED',
      'DELIVERED',
      'COLLECTED',
      'EXPIRED',
    ]);
    expect(list.orders[0]).not.toHaveProperty('handoverCode');
    const first = list.orders[0]!;
    expect(first).toMatchObject({ deliveryFee: 50, itemsTotal: 122, total: 172 }); // 20 × 1.2 + 14 × 7

    // It lacks one medicine: the demo customer takes the rest, and the stock follows the answer.
    const answered = pharmacyOrder.parse(
      (
        await call('POST', `/pharmacies/me/orders/${first.id}/respond`, token, {
          items: [
            { drugId: 'd_napa500', available: true },
            { drugId: 'd_seclo20', available: false },
          ],
        })
      ).json,
    );
    expect(answered).toMatchObject({ status: 'AWAITING_CUSTOMER', itemsTotal: 24, total: 74 });
    const me = await call('GET', '/pharmacies/me', token);
    expect((me.json.stock as Json[]).find((s) => s.drugId === 'd_seclo20')?.status).toBe(
      'OUT_OF_STOCK',
    );

    // The one already being prepared goes out, and the customer's code completes it.
    const accepted = list.orders[2]!;
    expect(
      (await call('POST', `/pharmacies/me/orders/${accepted.id}/dispatch`, token)).json.status,
    ).toBe('OUT_FOR_DELIVERY');
    const wrong = await call('POST', `/pharmacies/me/orders/${accepted.id}/complete`, token, {
      code: '0000',
    });
    expect(wrong).toMatchObject({
      status: 400,
      json: { error: { code: 'INVALID_CODE', details: { attemptsLeft: 4 } } },
    });
    const done = await call('POST', `/pharmacies/me/orders/${accepted.id}/complete`, token, {
      code: '1234',
    });
    expect(done.json.status).toBe('DELIVERED');
    expect(
      (await call('POST', `/pharmacies/me/orders/${accepted.id}/dispatch`, token)).json.error.code,
    ).toBe('ORDER_STATE');

    // Declining the other new order.
    const second = list.orders[1]!;
    expect(second.prescription).toHaveLength(2);
    const declined = await call('POST', `/pharmacies/me/orders/${second.id}/decline`, token, {
      reason: 'CLOSED',
    });
    expect(declined.json).toMatchObject({ status: 'DECLINED', closeReason: 'CLOSED' });
  });

  it('the dashboard sums the sample week, and lost demand waits for the plan', async () => {
    const token = await pharmacyToken('dash-shop@example.com');
    const d = pharmacyDashboard.parse(
      (await call('GET', '/pharmacies/me/dashboard', token, undefined, { days: 7 })).json,
    );
    expect(d).toMatchObject({
      days: 7,
      partner: false,
      waiting: 2,
      inProgress: 1,
      received: 7,
      completed: 3,
      missed: 1,
      customers: 2, // Nasrin twice, Jamal once
      repeatCustomers: 1,
      missedDemand: null,
    });
    expect(d.shown).toBe(81);
    expect(d.daily).toHaveLength(7);
    expect(d.topMedicines[0]).toMatchObject({ drugId: 'd_seclo20', qty: 28 });
    expect(
      (await call('GET', '/pharmacies/me/dashboard', token, undefined, { days: 12 })).status,
    ).toBe(400);
  });

  it('a family account has no store orders', async () => {
    const login = await call('POST', '/auth/login', null, {
      email: 'family-orders@example.com',
      password: 'x',
    });
    const family = login.json.token as string;
    expect((await call('GET', '/pharmacies/me/orders', family)).status).toBe(403);
    expect((await call('GET', '/pharmacies/me/dashboard', family)).status).toBe(403);
  });

  it('decodes URL-encoded non-ASCII drug IDs when updating stock', async () => {
    const token = await pharmacyToken('encoded-stock@example.com');
    const drugId = 'dgda-min痛-10';
    const res = await call('PUT', `/pharmacies/me/stock/${encodeURIComponent(drugId)}`, token, {
      status: 'IN_STOCK',
    });
    expect(res.status).toBe(200);
    const me = await call('GET', '/pharmacies/me', token);
    expect(me.json.stock).toContainEqual(expect.objectContaining({ drugId, status: 'IN_STOCK' }));
  });

  it('matches area searches case-insensitively in mock mode', async () => {
    const token = await pharmacyToken('area-case@example.com');
    await call('PUT', '/pharmacies/me/profile', token, {
      name: 'Uttara Care Pharmacy',
      address: 'Sector 7, Uttara, Dhaka',
      phone: '01700001111',
      openingHours: '9am - 11pm',
      lat: 23.8759,
      lng: 90.3795,
    });
    const res = await call('GET', '/pharmacies', token, undefined, { area: 'uTtArA' });
    expect(res.status).toBe(200);
    expect(res.json.pharmacies).toContainEqual(
      expect.objectContaining({ name: 'Uttara Care Pharmacy' }),
    );
  });
});
