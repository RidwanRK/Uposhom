import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import {
  completeOrderBody,
  createOrderBody,
  attachablePrescriptionsResponse,
  customerOrder,
  customerOrdersResponse,
  dashboardQuery,
  declineOrderBody,
  failOrderBody,
  orderQuoteBody,
  orderQuoteResponse,
  pharmacyDashboard,
  pharmacyOrder,
  pharmacyOrdersResponse,
  respondOrderBody,
} from '@uposhom/shared';
import { DomainError, useDomainErrors } from '../domain/errors.js';
import type { OrderService } from '../domain/orders.js';

const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const r = schema.safeParse(value);
  if (!r.success) throw new DomainError('INVALID_INPUT', 400);
  return r.data;
};

const userOf = (req: FastifyRequest): string => {
  const id = req.auth?.userId;
  if (!id) throw new DomainError('FORBIDDEN', 403);
  return id;
};

type IdReq = FastifyRequest<{ Params: { id: string } }>;

/**
 * Medicine orders (domain/orders.ts), under /api/v1. Customers use /orders; a Pharmacy account
 * uses /pharmacies/me/orders for its own store. Responses are checked against the shared contracts.
 */
export function orderRoutes(orders: OrderService) {
  return async function register(app: FastifyInstance): Promise<void> {
    useDomainErrors(app);
    app.addHook('preHandler', app.authenticate);

    // The customer
    app.post('/orders/quote', async (req) =>
      orderQuoteResponse.parse(await orders.quote(userOf(req), parse(orderQuoteBody, req.body))),
    );
    app.post('/orders', async (req, reply) => {
      const order = await orders.create(userOf(req), parse(createOrderBody, req.body));
      return reply.code(201).send(customerOrder.parse(order));
    });
    app.get('/orders/prescriptions', async (req) =>
      attachablePrescriptionsResponse.parse(await orders.attachable(userOf(req))),
    );
    app.get('/orders', async (req) =>
      customerOrdersResponse.parse(await orders.listMine(userOf(req))),
    );
    app.get('/orders/:id', async (req: IdReq) =>
      customerOrder.parse(await orders.getMine(userOf(req), req.params.id)),
    );
    app.post('/orders/:id/approve', async (req: IdReq) =>
      customerOrder.parse(await orders.approve(userOf(req), req.params.id)),
    );
    app.post('/orders/:id/cancel', async (req: IdReq) =>
      customerOrder.parse(await orders.cancel(userOf(req), req.params.id)),
    );

    // The pharmacy
    app.get('/pharmacies/me/dashboard', async (req) =>
      pharmacyDashboard.parse(
        await orders.dashboard(userOf(req), parse(dashboardQuery, req.query).days as 7 | 30),
      ),
    );
    app.get('/pharmacies/me/orders', async (req) =>
      pharmacyOrdersResponse.parse(await orders.listForStore(userOf(req))),
    );
    app.get('/pharmacies/me/orders/:id', async (req: IdReq) =>
      pharmacyOrder.parse(await orders.getForStore(userOf(req), req.params.id)),
    );
    app.post('/pharmacies/me/orders/:id/respond', async (req: IdReq) =>
      pharmacyOrder.parse(
        await orders.respond(userOf(req), req.params.id, parse(respondOrderBody, req.body).items),
      ),
    );
    app.post('/pharmacies/me/orders/:id/decline', async (req: IdReq) =>
      pharmacyOrder.parse(
        await orders.decline(userOf(req), req.params.id, parse(declineOrderBody, req.body).reason),
      ),
    );
    app.post('/pharmacies/me/orders/:id/dispatch', async (req: IdReq) =>
      pharmacyOrder.parse(await orders.dispatch(userOf(req), req.params.id)),
    );
    app.post('/pharmacies/me/orders/:id/complete', async (req: IdReq) =>
      pharmacyOrder.parse(
        await orders.complete(userOf(req), req.params.id, parse(completeOrderBody, req.body).code),
      ),
    );
    app.post('/pharmacies/me/orders/:id/fail', async (req: IdReq) =>
      pharmacyOrder.parse(
        await orders.fail(userOf(req), req.params.id, parse(failOrderBody, req.body).reason),
      ),
    );
  };
}
