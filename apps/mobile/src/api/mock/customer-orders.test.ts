import { describe, expect, it } from 'vitest';
import {
  attachablePrescriptionsResponse,
  customerOrder,
  customerOrdersResponse,
  orderQuoteResponse,
  pharmaciesResponse,
  pharmacyOrdersResponse,
} from '@uposhom/shared';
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

const HOME = { lat: 23.75, lng: 90.37 };
const ITEMS = [
  { drugId: 'd_seclo20', qty: 14 },
  { drugId: 'd_omep20', qty: 10 },
];
const contact = {
  contactName: 'Rahim',
  contactPhone: '01712345678',
  address: 'House 3, Road 7, Dhanmondi',
  ...HOME,
};

async function family(email: string) {
  const login = await call('POST', '/auth/login', null, { email, password: 'x' });
  return login.json.token as string;
}

async function pharmacy(email: string) {
  const form = { email, accountType: 'PHARMACY', name: 'Shop', password: 'password1' };
  await call('POST', '/auth/signup/request', null, form);
  return (await call('POST', '/auth/signup/verify', null, { ...form, otp: '123456' })).json
    .token as string;
}

const quote = async (token: string, fulfilment: 'DELIVERY' | 'PICKUP') =>
  orderQuoteResponse.parse(
    (await call('POST', '/orders/quote', token, { items: ITEMS, fulfilment, ...HOME })).json,
  );

// The mock keeps every account for the whole file, so the order of these tests matters.
describe('mock customer orders', () => {
  it('lists no demo pharmacies: only stores of Pharmacy accounts', async () => {
    const token = await family('buyer-empty@example.com');
    expect((await quote(token, 'DELIVERY')).stores).toEqual([]);
    const search = await call('GET', '/pharmacies', token, undefined, { drugId: 'd_seclo20' });
    expect(pharmaciesResponse.parse(search.json).pharmacies).toEqual([]);

    await pharmacy('shop-first@example.com');
    const found = pharmaciesResponse.parse(
      (await call('GET', '/pharmacies', token, undefined, { drugId: 'd_seclo20' })).json,
    ).pharmacies;
    expect(found).toEqual([
      expect.objectContaining({ name: 'আপনার ফার্মেসি', stockStatus: 'IN_STOCK', distanceKm: 0 }),
    ]);
    const q = await quote(token, 'DELIVERY');
    expect(q.itemsTotal).toBe(143); // 14 × 7 + 10 × 4.5
    expect(q.stores).toEqual([
      expect.objectContaining({ inStockCount: 2, deliveryFee: 40, total: 183 }),
    ]);
  });

  it('an order reaches the store’s Orders tab and is closed with the customer’s code', async () => {
    const shop = await pharmacy('shop-live@example.com');
    const token = await family('buyer-live@example.com');
    const rx = attachablePrescriptionsResponse.parse(
      (await call('GET', '/orders/prescriptions', token)).json,
    );
    expect(rx.prescriptions).toHaveLength(1);

    // The newest store is the second one listed (both are in Dhanmondi with the same stock).
    const live = (await quote(token, 'PICKUP')).stores.find((s) =>
      s.pharmacyId.endsWith(String(shop.split('.')[1])),
    );
    expect(live).toMatchObject({ deliveryFee: null, total: 143 });

    const order = customerOrder.parse(
      (
        await call('POST', '/orders', token, {
          pharmacyId: live!.pharmacyId,
          items: ITEMS,
          fulfilment: 'PICKUP',
          contactName: 'Rahim',
          contactPhone: '+8801712345678',
          prescriptionId: rx.prescriptions[0]!.id,
        })
      ).json,
    );

    const inbox = pharmacyOrdersResponse.parse(
      (await call('GET', '/pharmacies/me/orders', shop)).json,
    );
    const seen = inbox.orders.find((o) => o.id === order.id)!;
    expect(seen).toMatchObject({ status: 'REQUESTED', contactPhone: '01712345678' });
    expect(seen.prescription).toHaveLength(2);
    expect(seen).not.toHaveProperty('handoverCode');

    await call('POST', `/pharmacies/me/orders/${order.id}/respond`, shop, {
      items: [
        { drugId: 'd_seclo20', available: true },
        { drugId: 'd_omep20', available: false },
      ],
    });
    const waiting = customerOrder.parse((await call('GET', `/orders/${order.id}`, token)).json);
    expect(waiting).toMatchObject({ status: 'AWAITING_CUSTOMER', total: 98 });
    expect(
      customerOrder.parse((await call('POST', `/orders/${order.id}/approve`, token)).json).status,
    ).toBe('ACCEPTED');
    await call('POST', `/pharmacies/me/orders/${order.id}/dispatch`, shop);
    const done = await call('POST', `/pharmacies/me/orders/${order.id}/complete`, shop, {
      code: order.handoverCode,
    });
    expect(done.json.status).toBe('COLLECTED');
    const mine = customerOrdersResponse.parse((await call('GET', '/orders', token)).json);
    expect(mine.orders[0]).toMatchObject({ id: order.id, status: 'COLLECTED', handoverCode: null });
  });

  it('two open orders at most, and a customer may cancel before it leaves', async () => {
    const token = await family('buyer-limit@example.com');
    const store = (await quote(token, 'DELIVERY')).stores[0]!;
    const place = () =>
      call('POST', '/orders', token, {
        pharmacyId: store.pharmacyId,
        items: ITEMS,
        fulfilment: 'DELIVERY',
        ...contact,
      });
    const a = customerOrder.parse((await place()).json);
    await place();
    expect((await place()).json).toMatchObject({
      error: { code: 'LIMIT_REACHED', message: 'OPEN_ORDERS' },
    });
    const cancelled = customerOrder.parse(
      (await call('POST', `/orders/${a.id}/cancel`, token)).json,
    );
    expect(cancelled).toMatchObject({ status: 'CANCELLED', handoverCode: null });
    expect(
      (await call('POST', '/orders/quote', token, { items: ITEMS, fulfilment: 'DELIVERY' })).json,
    ).toMatchObject({ error: { message: 'LOCATION' } });
  });
});
