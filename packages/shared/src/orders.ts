import { z } from 'zod';

/**
 * Medicine orders: a customer picks medicines, then a store; the store's own staff deliver (or the
 * customer collects), and the customer pays cash on delivery. Prices are fixed: the catalogue price
 * of each medicine, copied into the order when it is placed, plus a delivery charge by distance
 * that the pharmacy keeps. A pharmacy can say which medicines it has, never change a price.
 *
 * Money is in taka with up to two decimals (the server keeps whole paisa).
 */

export const orderStatus = z.enum([
  'REQUESTED', // waiting for the pharmacy
  'AWAITING_CUSTOMER', // the pharmacy lacks some medicines: the customer approves the smaller order
  'ACCEPTED', // the pharmacy is preparing it
  'OUT_FOR_DELIVERY',
  'READY_FOR_PICKUP',
  'DELIVERED',
  'COLLECTED',
  'DECLINED',
  'EXPIRED', // the pharmacy did not answer in time, or the customer did not approve in time
  'CANCELLED',
  'FAILED', // delivery failed, or the customer never came
]);
export type OrderStatus = z.infer<typeof orderStatus>;

export const fulfilment = z.enum(['DELIVERY', 'PICKUP']);
export type Fulfilment = z.infer<typeof fulfilment>;

export const orderItemInput = z.object({
  drugId: z.string().min(1).max(100),
  qty: z.number().int().min(1).max(500),
});
export type OrderItemInput = z.infer<typeof orderItemInput>;

const items = z.array(orderItemInput).min(1).max(20);

/** The store picker: the chosen medicines priced at each nearby store. */
export const orderQuoteBody = z.object({
  items,
  fulfilment,
  /** Where to deliver (required for delivery), or where the customer is (for pickup). */
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type OrderQuoteBody = z.infer<typeof orderQuoteBody>;

export const orderLine = z.object({
  drugId: z.string(),
  nameEn: z.string(),
  nameBn: z.string(),
  strength: z.string(),
  form: z.string(),
  unitPrice: z.number(),
  qty: z.number().int(),
  lineTotal: z.number(),
});
export type OrderLine = z.infer<typeof orderLine>;

export const quoteStore = z.object({
  pharmacyId: z.string(),
  name: z.string(),
  address: z.string(),
  phone: z.string(),
  distanceKm: z.number().nullable(),
  isPartner: z.boolean(),
  /** How many of the chosen medicines the store marked in stock. */
  inStockCount: z.number().int(),
  itemCount: z.number().int(),
  itemsTotal: z.number(),
  /** Null when the store cannot deliver here (no location pin, or too far). */
  deliveryFee: z.number().nullable(),
  /** Medicines plus delivery; null when this fulfilment is not possible at this store. */
  total: z.number().nullable(),
});
export type QuoteStore = z.infer<typeof quoteStore>;

export const orderQuoteResponse = z.object({
  lines: z.array(orderLine),
  itemsTotal: z.number(),
  /** Best first: the most medicines in stock, then partners, then the nearest. */
  stores: z.array(quoteStore),
});
export type OrderQuoteResponse = z.infer<typeof orderQuoteResponse>;

export const createOrderBody = z.object({
  pharmacyId: z.string().min(1),
  items,
  fulfilment,
  contactName: z.string().trim().min(1).max(60),
  /** A Bangladeshi mobile number: 01XXXXXXXXX, with or without +88. */
  contactPhone: z
    .string()
    .trim()
    .regex(/^(\+?88)?01[3-9]\d{8}$/),
  address: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  note: z.string().trim().max(200).optional(),
  /** Optional: one of the customer's confirmed prescriptions, shown to the pharmacist. */
  prescriptionId: z.string().min(1).optional(),
});
export type CreateOrderBody = z.infer<typeof createOrderBody>;

export const orderItemView = orderLine.extend({
  /** Null until the pharmacy answers. */
  available: z.boolean().nullable(),
});
export type OrderItemView = z.infer<typeof orderItemView>;

const orderBase = z.object({
  id: z.string(),
  code: z.string(),
  status: orderStatus,
  fulfilment,
  items: z.array(orderItemView),
  /** The medicines the pharmacy has (all of them until it answers). */
  itemsTotal: z.number(),
  deliveryFee: z.number(),
  total: z.number(),
  distanceKm: z.number().nullable(),
  address: z.string().nullable(),
  note: z.string().nullable(),
  /** Why it ended: DECLINED, EXPIRED, CANCELLED or FAILED. */
  closeReason: z.string().nullable(),
  createdAt: z.string(),
  /** When a REQUESTED or AWAITING_CUSTOMER order runs out. */
  expiresAt: z.string().nullable(),
  respondedAt: z.string().nullable(),
  dispatchedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
});

/** What the customer sees. */
export const customerOrder = orderBase.extend({
  pharmacy: z.object({
    id: z.string(),
    name: z.string(),
    address: z.string(),
    phone: z.string(),
  }),
  /** Given to the pharmacy at the door or the counter. Only while the order is open. */
  handoverCode: z.string().nullable(),
});
export type CustomerOrder = z.infer<typeof customerOrder>;

export const prescriptionLine = z.object({
  brandName: z.string(),
  strength: z.string().nullable(),
  pattern: z.string(),
  durationDays: z.number().nullable(),
});

/** What the pharmacy sees. The customer's contact is hidden a week after the order ends. */
export const pharmacyOrder = orderBase.extend({
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  prescription: z.array(prescriptionLine).nullable(),
});
export type PharmacyOrder = z.infer<typeof pharmacyOrder>;

export const customerOrdersResponse = z.object({ orders: z.array(customerOrder) });

/** A confirmed prescription the customer may attach to an order (theirs or a family member's). */
export const attachablePrescription = z.object({
  id: z.string(),
  profileName: z.string(),
  confirmedAt: z.string(),
  /** False when it is switched off: it cannot be attached to a new order. */
  active: z.boolean().optional(),
  items: z.array(z.object({ brandName: z.string(), strength: z.string().nullable() })),
});
export type AttachablePrescription = z.infer<typeof attachablePrescription>;
export const attachablePrescriptionsResponse = z.object({
  prescriptions: z.array(attachablePrescription),
});
export const pharmacyOrdersResponse = z.object({ orders: z.array(pharmacyOrder) });

export const declineReason = z.enum(['OUT_OF_STOCK', 'CLOSED', 'TOO_FAR', 'OTHER']);
export type DeclineReason = z.infer<typeof declineReason>;
export const failReason = z.enum(['CUSTOMER_UNREACHABLE', 'CUSTOMER_REFUSED', 'NO_SHOW', 'OTHER']);
export type FailReason = z.infer<typeof failReason>;

/** The pharmacy's answer: every medicine of the order, available or not. */
export const respondOrderBody = z.object({
  items: z.array(z.object({ drugId: z.string(), available: z.boolean() })).min(1),
});
export const declineOrderBody = z.object({ reason: declineReason });
export const completeOrderBody = z.object({ code: z.string().regex(/^\d{4}$/) });
export const failOrderBody = z.object({ reason: failReason });

/**
 * The pharmacy's dashboard: what Uposhom brought the store in the last 7 or 30 days. Money in taka.
 * `missedDemand` (medicines customers wanted that the store did not have) is a Partner feature:
 * null when the store has no active plan.
 */
export const pharmacyDashboard = z.object({
  days: z.number().int(),
  partner: z.boolean(),
  /** Orders waiting for an answer now, and orders in progress now. */
  waiting: z.number().int(),
  inProgress: z.number().int(),
  /** Times customers were shown the store, in drug search and the order store picker. */
  shown: z.number().int(),
  received: z.number().int(),
  completed: z.number().int(),
  /** Expired without an answer. */
  missed: z.number().int(),
  declined: z.number().int(),
  /** Accepted ÷ received, 0–100; null with no orders. */
  acceptanceRate: z.number().nullable(),
  avgResponseMinutes: z.number().nullable(),
  /** Completed orders: everything the customers paid, and the delivery charges in it. */
  sales: z.number(),
  deliveryEarned: z.number(),
  customers: z.number().int(),
  repeatCustomers: z.number().int(),
  daily: z.array(
    z.object({ date: z.string(), received: z.number().int(), completed: z.number().int() }),
  ),
  topMedicines: z.array(
    z.object({
      drugId: z.string(),
      nameEn: z.string(),
      nameBn: z.string(),
      strength: z.string(),
      qty: z.number().int(),
      orders: z.number().int(),
    }),
  ),
  missedDemand: z
    .array(
      z.object({
        drugId: z.string(),
        nameEn: z.string(),
        nameBn: z.string(),
        strength: z.string(),
        times: z.number().int(),
      }),
    )
    .nullable(),
});
export type PharmacyDashboard = z.infer<typeof pharmacyDashboard>;
export const dashboardQuery = z.object({
  days: z.coerce
    .number()
    .int()
    .pipe(z.union([z.literal(7), z.literal(30)]))
    .default(7),
});
