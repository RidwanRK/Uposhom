import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachablePrescriptionsResponse,
  customerOrder,
  customerOrdersResponse,
  orderQuoteResponse,
  pharmacyOrdersResponse,
} from '@uposhom/shared';
import { mockRequest } from './server';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// The mock "network" waits 120 ms per call and the demo stores answer on timers: fake time.
const call = async (method: string, path: string, token: string | null, body?: unknown) => {
  const pending = mockRequest({ method, path, query: {}, body, token });
  await vi.advanceTimersByTimeAsync(1000);
  const res = await pending;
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

describe('mock customer orders', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('a demo store answers by itself: accepted, on its way, delivered', async () => {
    const token = await family('buyer-auto@example.com');
    const quote = orderQuoteResponse.parse(
      (
        await call('POST', '/orders/quote', token, {
          items: ITEMS,
          fulfilment: 'DELIVERY',
          ...HOME,
        })
      ).json,
    );
    expect(quote.itemsTotal).toBe(143); // 14 × 7 + 10 × 4.5
    const best = quote.stores[0]!;
    expect(best).toMatchObject({ inStockCount: 2, isPartner: true });
    expect(best.total).toBe(143 + best.deliveryFee!);

    const placed = await call('POST', '/orders', token, {
      pharmacyId: best.pharmacyId,
      items: ITEMS,
      fulfilment: 'DELIVERY',
      ...contact,
    });
    expect(placed.status).toBe(201);
    const order = customerOrder.parse(placed.json);
    expect(order).toMatchObject({ status: 'REQUESTED', total: best.total });
    expect(order.handoverCode).toMatch(/^\d{4}$/);

    const status = async () =>
      customerOrder.parse((await call('GET', `/orders/${order.id}`, token)).json).status;
    await vi.advanceTimersByTimeAsync(6000);
    expect(await status()).toBe('ACCEPTED');
    await vi.advanceTimersByTimeAsync(8000);
    expect(await status()).toBe('OUT_FOR_DELIVERY');
    await vi.advanceTimersByTimeAsync(20000);
    expect(await status()).toBe('DELIVERED');
    const list = customerOrdersResponse.parse((await call('GET', '/orders', token)).json);
    expect(list.orders[0]).toMatchObject({ id: order.id, handoverCode: null });
  });

  it('an order to a Pharmacy account in the same session reaches its Orders tab', async () => {
    const form = {
      email: 'shop-live@example.com',
      accountType: 'PHARMACY',
      name: 'Live',
      password: 'password1',
    };
    await call('POST', '/auth/signup/request', null, form);
    const shop = (await call('POST', '/auth/signup/verify', null, { ...form, otp: '123456' })).json
      .token as string;

    const token = await family('buyer-live@example.com');
    const rx = attachablePrescriptionsResponse.parse(
      (await call('GET', '/orders/prescriptions', token)).json,
    );
    expect(rx.prescriptions).toHaveLength(1);

    const quote = orderQuoteResponse.parse(
      (await call('POST', '/orders/quote', token, { items: ITEMS, fulfilment: 'PICKUP', ...HOME }))
        .json,
    );
    const live = quote.stores.find((s) => s.name === 'আপনার ফার্মেসি');
    expect(live).toBeDefined();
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

    // The pharmacy sees it with the contact and the prescription, never the code.
    const inbox = pharmacyOrdersResponse.parse(
      (await call('GET', '/pharmacies/me/orders', shop)).json,
    );
    const seen = inbox.orders.find((o) => o.id === order.id)!;
    expect(seen).toMatchObject({ status: 'REQUESTED', contactPhone: '01712345678' });
    expect(seen.prescription).toHaveLength(2);
    expect(seen).not.toHaveProperty('handoverCode');

    // It lacks one medicine; the customer approves; it is ready; the customer's code closes it.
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
    expect(customerOrder.parse((await call('GET', `/orders/${order.id}`, token)).json).status).toBe(
      'READY_FOR_PICKUP',
    );
    const done = await call('POST', `/pharmacies/me/orders/${order.id}/complete`, shop, {
      code: order.handoverCode,
    });
    expect(done.json.status).toBe('COLLECTED');
    expect(customerOrder.parse((await call('GET', `/orders/${order.id}`, token)).json).status).toBe(
      'COLLECTED',
    );
  });

  it('two open orders at most, and a customer may cancel before it leaves', async () => {
    const token = await family('buyer-limit@example.com');
    const quote = orderQuoteResponse.parse(
      (
        await call('POST', '/orders/quote', token, {
          items: ITEMS,
          fulfilment: 'DELIVERY',
          ...HOME,
        })
      ).json,
    );
    const place = () =>
      call('POST', '/orders', token, {
        pharmacyId: quote.stores[0]!.pharmacyId,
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
