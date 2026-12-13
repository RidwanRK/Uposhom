import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  sql,
} from 'drizzle-orm';
import {
  accountSettings,
  agentTraces,
  appointments,
  auditLog,
  deviceTokens,
  doctorSummaries,
  doseEvents,
  doseLogs,
  escalations,
  familyCircles,
  invites,
  links,
  memberDevices,
  notices,
  pharmacies,
  pharmacyDailyStats,
  pharmacyOrderItems,
  pharmacyOrders,
  pharmacyStock,
  prescriptionItems,
  prescriptions,
  profiles,
  reportValues,
  reports,
  symptomLogs,
  type Db,
} from '@uposhom/db';
import type {
  DomainStore,
  EscalationRecord,
  LinkRecord,
  OrderItemRecord,
  OrderRecord,
  PharmacyRecord,
  PrescriptionItemRecord,
  ReportRecord,
  SymptomLogRecord,
  DoseRecord,
  DoseView,
  PrescriptionRecord,
  ProfileRecord,
} from './types.js';

type ProfileRow = typeof profiles.$inferSelect;
type AuditRow = typeof auditLog.$inferSelect;

const toAudit = (r: AuditRow) => ({
  actorUserId: r.actorUserId,
  action: r.action,
  subjectType: r.subjectType,
  subjectId: r.subjectId,
  profileId: r.profileId,
  detail: (r.detail ?? null) as Record<string, unknown> | null,
  at: r.at,
});
type DoseRow = typeof doseEvents.$inferSelect;

const toProfile = (r: ProfileRow): ProfileRecord => ({
  id: r.id,
  circleId: r.circleId,
  userId: r.userId,
  name: r.name,
  relationship: r.relationship,
  age: r.age,
  allergies: r.allergies,
  mealTimes: {
    morning: r.mealMorning,
    noon: r.mealNoon,
    evening: r.mealEvening,
    night: r.mealNight,
  },
  quietHours: r.quietStart && r.quietEnd ? { start: r.quietStart, end: r.quietEnd } : null,
  subscriberId: r.subscriberId,
  smsTag: r.smsTag,
  createdAt: r.createdAt,
});

const profileRow = (p: ProfileRecord) => ({
  id: p.id,
  circleId: p.circleId,
  userId: p.userId,
  name: p.name,
  relationship: p.relationship,
  age: p.age,
  allergies: p.allergies,
  mealMorning: p.mealTimes.morning,
  mealNoon: p.mealTimes.noon,
  mealEvening: p.mealTimes.evening,
  mealNight: p.mealTimes.night,
  quietStart: p.quietHours?.start ?? null,
  quietEnd: p.quietHours?.end ?? null,
  subscriberId: p.subscriberId,
  smsTag: p.smsTag,
  createdAt: p.createdAt,
});

const toDose = (r: DoseRow): DoseRecord => ({
  id: r.id,
  profileId: r.profileId,
  prescriptionItemId: r.prescriptionItemId,
  idempotencyKey: r.idempotencyKey,
  courseDate: r.courseDate,
  slot: r.slot,
  quantity: Number(r.quantity),
  mealRelation: r.mealRelation,
  dueAt: r.dueAt,
  isCritical: r.isCritical,
  status: r.status,
  stage: r.stage,
  snoozedUntil: r.snoozedUntil,
  actedAt: r.actedAt,
  onHold: r.onHold,
});

const toPrescription = (r: typeof prescriptions.$inferSelect): PrescriptionRecord => ({
  id: r.id,
  profileId: r.profileId,
  status: r.status,
  startDate: r.startDate,
  createdBy: r.createdBy,
  confirmedBy: r.confirmedBy,
  confirmedAt: r.confirmedAt,
  stoppedAt: r.stoppedAt,
  ...(r.quickTake ? { quickTake: true } : {}),
  ...(r.scanned ? { scanned: true } : {}),
  clinicalNotes: (r.clinicalNotes as PrescriptionRecord['clinicalNotes']) ?? null,
  summary: (r.summary as PrescriptionRecord['summary']) ?? null,
  createdAt: r.createdAt,
});

const toLink = (r: typeof links.$inferSelect): LinkRecord => ({
  id: r.id,
  userId: r.userId,
  profileId: r.profileId,
  role: r.role,
  isSecondaryCaregiver: r.isSecondaryCaregiver,
  createdAt: r.createdAt,
});

const toEscalation = (r: typeof escalations.$inferSelect): EscalationRecord => ({
  doseEventId: r.doseEventId,
  level: r.level,
  notifiedUserId: r.notifiedUserId,
  idempotencyKey: r.idempotencyKey,
  sentAt: r.sentAt,
  acknowledgedAt: r.acknowledgedAt,
  acknowledgedVia: r.acknowledgedVia,
});

const toItem = (r: typeof prescriptionItems.$inferSelect): PrescriptionItemRecord => ({
  id: r.id,
  prescriptionId: r.prescriptionId,
  position: r.position,
  brandName: r.brandName,
  strength: r.strength,
  form: r.form,
  parsedPattern: r.parsedPattern,
  mealRelation: r.mealRelation,
  ...(r.doseTimes ? { times: r.doseTimes } : {}),
  durationDays: r.durationDays,
  pillCount: r.pillCount === null ? null : Number(r.pillCount),
  asNeeded: r.asNeeded,
  isCritical: r.isCritical,
  courseEndsOn: r.courseEndsOn,
  refillDueOn: r.refillDueOn,
});

const toReport = (r: typeof reports.$inferSelect): ReportRecord => ({
  id: r.id,
  profileId: r.profileId,
  title: r.title,
  reportDate: r.reportDate,
  center: r.center,
  testType: r.testType,
  createdBy: r.createdBy,
  createdAt: r.createdAt,
});

const toSymptom = (r: typeof symptomLogs.$inferSelect): SymptomLogRecord => ({
  id: r.id,
  profileId: r.profileId,
  source: r.source,
  data: (r.data ?? {}) as Record<string, unknown>,
  redFlag: r.redFlag,
  loggedAt: r.loggedAt,
});

const toPharmacy = (r: typeof pharmacies.$inferSelect): PharmacyRecord => ({
  id: r.id,
  ownerUserId: r.ownerUserId,
  name: r.name,
  address: r.address,
  lat: r.lat,
  lng: r.lng,
  phone: r.phone,
  openingHours: r.openingHours,
  isPartner: r.isPartner,
  priorityListing: r.priorityListing,
  createdAt: r.createdAt,
});

const toOrder = (r: typeof pharmacyOrders.$inferSelect): OrderRecord => ({
  id: r.id,
  code: r.code,
  pharmacyId: r.pharmacyId,
  customerUserId: r.customerUserId,
  prescriptionId: r.prescriptionId,
  fulfilment: r.fulfilment,
  status: r.status,
  itemsTotalPaisa: r.itemsTotalPaisa,
  deliveryFeePaisa: r.deliveryFeePaisa,
  distanceKm: r.distanceKm,
  contactName: r.contactName,
  contactPhoneEnc: r.contactPhoneEnc,
  address: r.address,
  lat: r.lat,
  lng: r.lng,
  note: r.note,
  handoverCode: r.handoverCode,
  codeAttempts: r.codeAttempts,
  codeLockedUntil: r.codeLockedUntil,
  closeReason: r.closeReason,
  createdAt: r.createdAt,
  expiresAt: r.expiresAt,
  remindedAt: r.remindedAt,
  respondedAt: r.respondedAt,
  dispatchedAt: r.dispatchedAt,
  closedAt: r.closedAt,
});

const toOrderItem = (r: typeof pharmacyOrderItems.$inferSelect): OrderItemRecord => ({
  orderId: r.orderId,
  position: r.position,
  drugBrandId: r.drugBrandId,
  nameEn: r.nameEn,
  nameBn: r.nameBn,
  strength: r.strength,
  form: r.form,
  unitPricePaisa: r.unitPricePaisa,
  qty: r.qty,
  available: r.available,
});

/** Domain store over the Drizzle schema in packages/db. */
export function createPostgresDomainStore(db: Db): DomainStore {
  // A new builder per query: a dynamic builder is changed in place by .where().
  const doseViews = () =>
    db
      .select({
        dose: doseEvents,
        brandName: prescriptionItems.brandName,
        strength: prescriptionItems.strength,
        form: prescriptionItems.form,
      })
      .from(doseEvents)
      .innerJoin(prescriptionItems, eq(prescriptionItems.id, doseEvents.prescriptionItemId))
      .$dynamic();

  const toView = (r: {
    dose: DoseRow;
    brandName: string;
    strength: string | null;
    form: string | null;
  }): DoseView => ({
    ...toDose(r.dose),
    brandName: r.brandName,
    strength: r.strength,
    form: r.form,
  });

  /** Orders with their items, in the order given. */
  async function withItems(
    rows: Array<typeof pharmacyOrders.$inferSelect>,
  ): Promise<Array<{ order: OrderRecord; items: OrderItemRecord[] }>> {
    if (!rows.length) return [];
    const itemRows = await db
      .select()
      .from(pharmacyOrderItems)
      .where(
        inArray(
          pharmacyOrderItems.orderId,
          rows.map((r) => r.id),
        ),
      )
      .orderBy(asc(pharmacyOrderItems.orderId), asc(pharmacyOrderItems.position));
    return rows.map((r) => ({
      order: toOrder(r),
      items: itemRows.filter((i) => i.orderId === r.id).map(toOrderItem),
    }));
  }

  return {
    circles: {
      async findByOwner(userId) {
        const [r] = await db
          .select()
          .from(familyCircles)
          .where(eq(familyCircles.ownerUserId, userId));
        return r ? { id: r.id, ownerUserId: r.ownerUserId, createdAt: r.createdAt } : null;
      },
      async findById(id) {
        const [r] = await db.select().from(familyCircles).where(eq(familyCircles.id, id));
        return r ? { id: r.id, ownerUserId: r.ownerUserId, createdAt: r.createdAt } : null;
      },
      async createWithSelf({ circle, self, link }) {
        await db.transaction(async (tx) => {
          await tx.insert(familyCircles).values(circle);
          await tx.insert(profiles).values(profileRow(self));
          await tx.insert(links).values(link);
        });
      },
    },
    profiles: {
      async findById(id) {
        const [r] = await db.select().from(profiles).where(eq(profiles.id, id));
        return r ? toProfile(r) : null;
      },
      async listForUser(userId) {
        const rows = await db
          .select({ profile: profiles, role: links.role })
          .from(links)
          .innerJoin(profiles, eq(profiles.id, links.profileId))
          .where(eq(links.userId, userId))
          .orderBy(asc(profiles.createdAt), asc(profiles.id));
        return rows.map((r) => ({ profile: toProfile(r.profile), role: r.role }));
      },
      async countInCircle(circleId) {
        return db.$count(profiles, eq(profiles.circleId, circleId));
      },
      async create(profile, link) {
        await db.transaction(async (tx) => {
          await tx.insert(profiles).values(profileRow(profile));
          await tx.insert(links).values(link);
        });
      },
      async update(id, patch) {
        const set: Partial<ReturnType<typeof profileRow>> = {};
        if (patch.name !== undefined) set.name = patch.name;
        if (patch.relationship !== undefined) set.relationship = patch.relationship;
        if (patch.age !== undefined) set.age = patch.age;
        if (patch.allergies !== undefined) set.allergies = patch.allergies;
        if (patch.mealTimes) {
          set.mealMorning = patch.mealTimes.morning;
          set.mealNoon = patch.mealTimes.noon;
          set.mealEvening = patch.mealTimes.evening;
          set.mealNight = patch.mealTimes.night;
        }
        if (patch.quietHours !== undefined) {
          set.quietStart = patch.quietHours?.start ?? null;
          set.quietEnd = patch.quietHours?.end ?? null;
        }
        if (Object.keys(set).length === 0) {
          const [same] = await db.select().from(profiles).where(eq(profiles.id, id));
          return same ? toProfile(same) : null;
        }
        const [r] = await db.update(profiles).set(set).where(eq(profiles.id, id)).returning();
        return r ? toProfile(r) : null;
      },
      async roleOf(userId, profileId) {
        const [r] = await db
          .select({ role: links.role })
          .from(links)
          .where(and(eq(links.userId, userId), eq(links.profileId, profileId)));
        return r?.role ?? null;
      },
      async remove(id) {
        // Prescriptions, doses, links, reports and the rest follow by ON DELETE CASCADE.
        await db.delete(profiles).where(eq(profiles.id, id));
      },
      async findBySubscriberId(subscriberId) {
        const rows = await db
          .select()
          .from(profiles)
          .where(eq(profiles.subscriberId, subscriberId));
        return rows.map(toProfile);
      },
      async setOwnPhone(id, phone) {
        const rows = await db
          .update(profiles)
          .set({ subscriberId: phone?.subscriberId ?? null, phoneEnc: phone?.phoneEnc ?? null })
          .where(eq(profiles.id, id))
          .returning({ id: profiles.id });
        return rows.length > 0;
      },
      async addLink(link) {
        await db.insert(links).values(link);
      },
      async linksOf(profileId) {
        const rows = await db
          .select()
          .from(links)
          .where(eq(links.profileId, profileId))
          .orderBy(asc(links.createdAt), asc(links.id));
        return rows.map(toLink);
      },
    },
    links: {
      async findById(id) {
        const [r] = await db.select().from(links).where(eq(links.id, id));
        return r ? toLink(r) : null;
      },
      async setRole(id, role) {
        const [r] = await db.update(links).set({ role }).where(eq(links.id, id)).returning();
        return r ? toLink(r) : null;
      },
      async setSecondary(profileId, linkId) {
        await db
          .update(links)
          .set({ isSecondaryCaregiver: sql`${links.id} = ${linkId}` })
          .where(eq(links.profileId, profileId));
      },
      async remove(id) {
        const rows = await db.delete(links).where(eq(links.id, id)).returning({ id: links.id });
        return rows.length > 0;
      },
    },
    memberDevices: {
      async create(device) {
        await db.insert(memberDevices).values(device);
      },
      async findById(id) {
        const [r] = await db.select().from(memberDevices).where(eq(memberDevices.id, id));
        return r ?? null;
      },
      async findByPairHash(hash) {
        const [r] = await db.select().from(memberDevices).where(eq(memberDevices.pairHash, hash));
        return r ?? null;
      },
      async findByRefreshHash(hash) {
        const [r] = await db
          .select()
          .from(memberDevices)
          .where(eq(memberDevices.refreshHash, hash));
        return r ?? null;
      },
      async listForProfile(profileId) {
        return db
          .select()
          .from(memberDevices)
          .where(eq(memberDevices.profileId, profileId))
          .orderBy(asc(memberDevices.createdAt), asc(memberDevices.id));
      },
      async pair(id, pairHash, refreshHash, refreshExpiresAt, at) {
        // One statement: of two phones typing the same code at once, only one wins.
        const rows = await db
          .update(memberDevices)
          .set({
            pairHash: null,
            pairExpiresAt: null,
            refreshHash,
            refreshExpiresAt,
            pairedAt: at,
            lastSeenAt: at,
          })
          .where(and(eq(memberDevices.id, id), eq(memberDevices.pairHash, pairHash)))
          .returning({ id: memberDevices.id });
        return rows.length > 0;
      },
      async rotate(id, oldHash, newHash, expiresAt, at) {
        const rows = await db
          .update(memberDevices)
          .set({ refreshHash: newHash, refreshExpiresAt: expiresAt, lastSeenAt: at })
          .where(and(eq(memberDevices.id, id), eq(memberDevices.refreshHash, oldHash)))
          .returning({ id: memberDevices.id });
        return rows.length > 0;
      },
      async setAlsoSees(id, alsoSees) {
        await db.update(memberDevices).set({ alsoSees }).where(eq(memberDevices.id, id));
      },
      async remove(id) {
        await db.delete(memberDevices).where(eq(memberDevices.id, id));
      },
      async removePending(profileId) {
        await db
          .delete(memberDevices)
          .where(and(eq(memberDevices.profileId, profileId), isNull(memberDevices.pairedAt)));
      },
    },
    invites: {
      async create(invite) {
        const rows = await db
          .insert(invites)
          .values(invite)
          .onConflictDoNothing({
            target: [invites.profileId, invites.phoneKey],
            where: sql`accepted_at IS NULL`,
          })
          .returning({ id: invites.id });
        return rows.length > 0;
      },
      async openForPhone(phoneKey, now) {
        const rows = await db
          .select()
          .from(invites)
          .where(
            and(
              eq(invites.phoneKey, phoneKey),
              isNull(invites.acceptedAt),
              gt(invites.expiresAt, now),
            ),
          )
          .orderBy(asc(invites.createdAt), asc(invites.id));
        return rows;
      },
      async openForProfile(profileId, now) {
        const rows = await db
          .select()
          .from(invites)
          .where(
            and(
              eq(invites.profileId, profileId),
              isNull(invites.acceptedAt),
              gt(invites.expiresAt, now),
            ),
          )
          .orderBy(asc(invites.createdAt), asc(invites.id));
        return rows;
      },
      async accept(inviteId, link, at) {
        return db.transaction(async (tx) => {
          const [claimed] = await tx
            .update(invites)
            .set({ acceptedAt: at, acceptedBy: link.userId })
            .where(and(eq(invites.id, inviteId), isNull(invites.acceptedAt)))
            .returning({ id: invites.id });
          if (!claimed) return false;
          const added = await tx
            .insert(links)
            .values({ ...link, otpVerifiedAt: at })
            .onConflictDoNothing({ target: [links.userId, links.profileId] })
            .returning({ id: links.id });
          return added.length > 0;
        });
      },
    },
    prescriptions: {
      async findById(id) {
        const [r] = await db.select().from(prescriptions).where(eq(prescriptions.id, id));
        return r ? toPrescription(r) : null;
      },
      async saveConfirmed({ prescription, items, doses }) {
        await db.transaction(async (tx) => {
          // Only a draft's items are replaced. Deleting a confirmed item would cascade to its
          // doses and their history, so a confirmed prescription only ever gains rows.
          const [current] = await tx
            .select({ status: prescriptions.status })
            .from(prescriptions)
            .where(eq(prescriptions.id, prescription.id))
            .for('update');
          // Everything but the id is updated on conflict.
          const rest: Partial<typeof prescription> = { ...prescription };
          delete rest.id;
          await tx
            .insert(prescriptions)
            .values(prescription)
            .onConflictDoUpdate({ target: prescriptions.id, set: rest });
          if (current?.status === 'DRAFT') {
            await tx
              .delete(prescriptionItems)
              .where(eq(prescriptionItems.prescriptionId, prescription.id));
          }
          if (items.length) {
            await tx
              .insert(prescriptionItems)
              .values(
                items.map(({ times, ...i }) => ({
                  ...i,
                  doseTimes: times ?? null,
                  pillCount: i.pillCount === null ? null : String(i.pillCount),
                })),
              )
              .onConflictDoNothing({ target: prescriptionItems.id });
          }
          // Insert in chunks: a 90-day QID course is 360 rows, many items make thousands.
          for (let i = 0; i < doses.length; i += 500) {
            await tx
              .insert(doseEvents)
              .values(doses.slice(i, i + 500).map((d) => ({ ...d, quantity: String(d.quantity) })))
              .onConflictDoNothing({ target: doseEvents.idempotencyKey });
          }
        });
      },
      async listConfirmed(profileId) {
        const rows = await db
          .select()
          .from(prescriptions)
          .where(
            and(
              eq(prescriptions.profileId, profileId),
              eq(prescriptions.status, 'CONFIRMED'),
              eq(prescriptions.quickTake, false),
            ),
          )
          .orderBy(desc(prescriptions.confirmedAt), desc(prescriptions.id));
        if (!rows.length) return [];
        const itemRows = await db
          .select()
          .from(prescriptionItems)
          .where(
            inArray(
              prescriptionItems.prescriptionId,
              rows.map((r) => r.id),
            ),
          )
          .orderBy(asc(prescriptionItems.position));
        return rows.map((r) => ({
          prescription: toPrescription(r),
          items: itemRows.filter((i) => i.prescriptionId === r.id).map(toItem),
        }));
      },
      async setActive(id, active, at) {
        return db.transaction(async (tx) => {
          // The condition makes a repeated or simultaneous switch change nothing.
          const changed = await tx
            .update(prescriptions)
            .set({ stoppedAt: active ? null : at })
            .where(
              and(
                eq(prescriptions.id, id),
                eq(prescriptions.status, 'CONFIRMED'),
                active ? isNotNull(prescriptions.stoppedAt) : isNull(prescriptions.stoppedAt),
              ),
            )
            .returning({ id: prescriptions.id });
          if (!changed.length) return false;
          const ofThis = inArray(
            doseEvents.prescriptionItemId,
            tx
              .select({ id: prescriptionItems.id })
              .from(prescriptionItems)
              .where(eq(prescriptionItems.prescriptionId, id)),
          );
          await tx
            .update(doseEvents)
            .set({ onHold: !active, updatedAt: at })
            .where(
              active
                ? and(ofThis, eq(doseEvents.onHold, true), gt(doseEvents.dueAt, at))
                : and(ofThis, inArray(doseEvents.status, ['SCHEDULED', 'SNOOZED'])),
            );
          return true;
        });
      },
    },
    doses: {
      async findById(id) {
        const [r] = await doseViews().where(eq(doseEvents.id, id));
        return r ? toView(r) : null;
      },
      async listForProfile(profileId, from, to) {
        const rows = await doseViews()
          .where(
            and(
              eq(doseEvents.profileId, profileId),
              eq(doseEvents.onHold, false),
              gte(doseEvents.dueAt, from),
              lt(doseEvents.dueAt, to),
            ),
          )
          .orderBy(asc(doseEvents.dueAt), asc(doseEvents.id));
        return rows.map(toView);
      },
      async applyAction(id, patch, log) {
        return db.transaction(async (tx) => {
          const [r] = await tx
            .update(doseEvents)
            .set({ ...patch, updatedAt: log.at })
            .where(eq(doseEvents.id, id))
            .returning();
          if (!r) return null;
          await tx.insert(doseLogs).values(log);
          return toDose(r);
        });
      },
      async profilesWithDoses(from, to) {
        const rows = await db
          .selectDistinct({ profileId: doseEvents.profileId })
          .from(doseEvents)
          .where(
            and(
              eq(doseEvents.onHold, false),
              gte(doseEvents.dueAt, from),
              lt(doseEvents.dueAt, to),
            ),
          )
          .orderBy(asc(doseEvents.profileId));
        return rows.map((r) => r.profileId);
      },
      async listOpen(now, limit) {
        const base = sql`CASE WHEN ${doseEvents.status} = 'SNOOZED' AND ${doseEvents.snoozedUntil} IS NOT NULL THEN ${doseEvents.snoozedUntil} ELSE ${doseEvents.dueAt} END`;
        const rows = await db
          .select()
          .from(doseEvents)
          .where(and(ne(doseEvents.stage, 'CLOSED'), eq(doseEvents.onHold, false), lte(base, now)))
          .orderBy(asc(base), asc(doseEvents.id))
          .limit(limit);
        return rows.map(toDose);
      },
      async advance(id, from, patch, log) {
        return db.transaction(async (tx) => {
          const [r] = await tx
            .update(doseEvents)
            .set({ ...patch, updatedAt: log?.at ?? new Date() })
            .where(
              and(
                eq(doseEvents.id, id),
                eq(doseEvents.stage, from.stage),
                eq(doseEvents.status, from.status),
                eq(doseEvents.onHold, false),
              ),
            )
            .returning();
          if (!r) return null;
          if (log) await tx.insert(doseLogs).values(log);
          return toDose(r);
        });
      },
    },
    devices: {
      async upsert(device) {
        await db
          .insert(deviceTokens)
          .values(device)
          .onConflictDoUpdate({
            target: deviceTokens.expoToken,
            set: {
              userId: device.userId,
              platform: device.platform,
              lastSeenAt: device.lastSeenAt,
            },
          });
      },
      async listForUser(userId) {
        return db
          .select()
          .from(deviceTokens)
          .where(eq(deviceTokens.userId, userId))
          .orderBy(asc(deviceTokens.createdAt), asc(deviceTokens.id));
      },
      async removeToken(expoToken) {
        await db.delete(deviceTokens).where(eq(deviceTokens.expoToken, expoToken));
      },
    },
    escalations: {
      async record(row) {
        const inserted = await db
          .insert(escalations)
          .values({ ...row, acknowledgedAt: null, acknowledgedVia: null })
          .onConflictDoNothing({ target: escalations.idempotencyKey })
          .returning({ id: escalations.id });
        return inserted.length > 0;
      },
      async forDose(doseEventId) {
        const rows = await db
          .select()
          .from(escalations)
          .where(eq(escalations.doseEventId, doseEventId))
          .orderBy(asc(escalations.sentAt), asc(escalations.id));
        return rows.map(toEscalation);
      },
      async acknowledge(doseEventId, at, via) {
        const rows = await db
          .update(escalations)
          .set({ acknowledgedAt: at, acknowledgedVia: via })
          .where(and(eq(escalations.doseEventId, doseEventId), isNull(escalations.acknowledgedAt)))
          .returning({ id: escalations.id });
        return rows.length;
      },
      async listForUser(userId, since) {
        const rows = await db
          .select()
          .from(escalations)
          .where(and(eq(escalations.notifiedUserId, userId), gte(escalations.sentAt, since)))
          .orderBy(desc(escalations.sentAt), desc(escalations.id));
        return rows.map(toEscalation);
      },
    },
    notices: {
      async record(row) {
        const rows = await db
          .insert(notices)
          .values(row)
          .onConflictDoNothing({ target: notices.ref })
          .returning({ id: notices.id });
        return rows.length > 0;
      },
      async listForUser(userId, since) {
        return db
          .select()
          .from(notices)
          .where(and(eq(notices.userId, userId), gte(notices.createdAt, since)))
          .orderBy(desc(notices.createdAt), desc(notices.id));
      },
    },
    traces: {
      async record(row) {
        await db.insert(agentTraces).values({
          id: row.id,
          userId: row.userId,
          profileId: row.profileId,
          channel: row.channel,
          rootAgent: row.rootAgent,
          steps: {
            inputPreview: row.inputPreview,
            handoffs: row.handoffs,
            toolCalls: row.toolCalls,
          },
          durationMs: row.durationMs,
          createdAt: row.createdAt,
        });
      },
      async list(limit) {
        const rows = await db
          .select()
          .from(agentTraces)
          .orderBy(desc(agentTraces.createdAt), desc(agentTraces.id))
          .limit(limit);
        return rows.map((r) => {
          const steps = (r.steps ?? {}) as {
            inputPreview?: string | null;
            handoffs?: Array<{ from: string; to: string }>;
            toolCalls?: Array<{ name: string; durationMs: number }>;
          };
          return {
            id: r.id,
            userId: r.userId,
            profileId: r.profileId,
            channel: r.channel,
            rootAgent: r.rootAgent,
            inputPreview: steps.inputPreview ?? null,
            handoffs: steps.handoffs ?? [],
            toolCalls: steps.toolCalls ?? [],
            durationMs: r.durationMs ?? 0,
            createdAt: r.createdAt,
          };
        });
      },
      async purgeBefore(cutoff) {
        const rows = await db
          .delete(agentTraces)
          .where(lt(agentTraces.createdAt, cutoff))
          .returning({ id: agentTraces.id });
        return rows.length;
      },
    },
    audit: {
      async record(row) {
        await db.insert(auditLog).values(row);
      },
      async listForActor(actorUserId) {
        const rows = await db
          .select()
          .from(auditLog)
          .where(eq(auditLog.actorUserId, actorUserId))
          .orderBy(desc(auditLog.at), desc(auditLog.id));
        return rows.map(toAudit);
      },
      async listForProfile(profileId) {
        const rows = await db
          .select()
          .from(auditLog)
          .where(eq(auditLog.profileId, profileId))
          .orderBy(desc(auditLog.at), desc(auditLog.id));
        return rows.map(toAudit);
      },
      async purgeBefore(cutoff) {
        const rows = await db
          .delete(auditLog)
          .where(lt(auditLog.at, cutoff))
          .returning({ id: auditLog.id });
        return rows.length;
      },
    },
    appointments: {
      async create(row) {
        await db.insert(appointments).values(row);
      },
      async listForProfile(profileId, from) {
        return db
          .select()
          .from(appointments)
          .where(and(eq(appointments.profileId, profileId), gte(appointments.dueAt, from)))
          .orderBy(asc(appointments.dueAt), asc(appointments.id));
      },
      async listPendingDue(from, to) {
        return db
          .select()
          .from(appointments)
          .where(
            and(
              eq(appointments.reminderState, 'PENDING'),
              gte(appointments.dueAt, from),
              lt(appointments.dueAt, to),
            ),
          )
          .orderBy(asc(appointments.dueAt), asc(appointments.id));
      },
      async markReminded(id) {
        const rows = await db
          .update(appointments)
          .set({ reminderState: 'REMINDED' })
          .where(and(eq(appointments.id, id), eq(appointments.reminderState, 'PENDING')))
          .returning({ id: appointments.id });
        return rows.length > 0;
      },
    },
    items: {
      async confirmedForProfile(profileId, since) {
        const rows = await db
          .select({
            item: prescriptionItems,
            confirmedAt: prescriptions.confirmedAt,
            stoppedAt: prescriptions.stoppedAt,
            scanned: prescriptions.scanned,
          })
          .from(prescriptionItems)
          .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
          .where(
            and(
              eq(prescriptions.profileId, profileId),
              eq(prescriptions.status, 'CONFIRMED'),
              eq(prescriptions.quickTake, false),
              gte(prescriptions.confirmedAt, since),
            ),
          )
          .orderBy(desc(prescriptions.confirmedAt), asc(prescriptionItems.position));
        return rows.map((r) => ({
          item: toItem(r.item),
          confirmedAt: r.confirmedAt!,
          active: r.stoppedAt === null,
          scanned: r.scanned,
        }));
      },
      async refillDueBetween(fromDate, toDate) {
        const rows = await db
          .select({ item: prescriptionItems, profileId: prescriptions.profileId })
          .from(prescriptionItems)
          .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
          .where(
            and(
              eq(prescriptions.status, 'CONFIRMED'),
              isNull(prescriptions.stoppedAt),
              gte(prescriptionItems.refillDueOn, fromDate),
              lte(prescriptionItems.refillDueOn, toDate),
            ),
          )
          .orderBy(asc(prescriptionItems.id));
        return rows.map((r) => ({
          profileId: r.profileId,
          item: {
            id: r.item.id,
            prescriptionId: r.item.prescriptionId,
            position: r.item.position,
            brandName: r.item.brandName,
            strength: r.item.strength,
            form: r.item.form,
            parsedPattern: r.item.parsedPattern,
            mealRelation: r.item.mealRelation,
            durationDays: r.item.durationDays,
            pillCount: r.item.pillCount === null ? null : Number(r.item.pillCount),
            asNeeded: r.item.asNeeded,
            isCritical: r.item.isCritical,
            courseEndsOn: r.item.courseEndsOn,
            refillDueOn: r.item.refillDueOn,
          },
        }));
      },
    },
    reports: {
      async create(report, values) {
        await db.transaction(async (tx) => {
          await tx.insert(reports).values({
            id: report.id,
            profileId: report.profileId,
            title: report.title,
            reportDate: report.reportDate,
            center: report.center,
            testType: report.testType,
            createdBy: report.createdBy,
            createdAt: report.createdAt,
          });
          if (values.length) {
            await tx.insert(reportValues).values(
              values.map((v) => ({
                reportId: report.id,
                testName: v.testName,
                value: v.value,
                unit: v.unit,
                printedRange: v.printedRange,
                flag: v.flag,
                explanationBn: v.explanationBn,
              })),
            );
          }
        });
      },
      async findById(id) {
        const [r] = await db.select().from(reports).where(eq(reports.id, id));
        if (!r) return null;
        const rows = await db
          .select()
          .from(reportValues)
          .where(eq(reportValues.reportId, id))
          .orderBy(asc(reportValues.id));
        return {
          report: toReport(r),
          values: rows.map((v) => ({
            testName: v.testName,
            value: v.value,
            unit: v.unit,
            printedRange: v.printedRange,
            flag: v.flag,
            explanationBn: v.explanationBn,
          })),
        };
      },
      async listForProfiles(profileIds) {
        if (profileIds.length === 0) return [];
        const rows = await db
          .select()
          .from(reports)
          .where(inArray(reports.profileId, profileIds))
          .orderBy(desc(reports.createdAt), desc(reports.id));
        return rows.map(toReport);
      },
    },
    symptoms: {
      async record(log) {
        await db.insert(symptomLogs).values(log);
      },
      async findById(id) {
        const [r] = await db.select().from(symptomLogs).where(eq(symptomLogs.id, id));
        return r ? toSymptom(r) : null;
      },
      async listForProfile(profileId, limit) {
        const rows = await db
          .select()
          .from(symptomLogs)
          .where(eq(symptomLogs.profileId, profileId))
          .orderBy(desc(symptomLogs.loggedAt), desc(symptomLogs.id))
          .limit(limit);
        return rows.map(toSymptom);
      },
    },
    pharmacies: {
      async findByOwner(userId) {
        const [r] = await db.select().from(pharmacies).where(eq(pharmacies.ownerUserId, userId));
        return r ? toPharmacy(r) : null;
      },
      async findById(id) {
        const [r] = await db.select().from(pharmacies).where(eq(pharmacies.id, id));
        return r ? toPharmacy(r) : null;
      },
      async save(p) {
        const set = {
          ownerUserId: p.ownerUserId,
          name: p.name,
          address: p.address,
          lat: p.lat,
          lng: p.lng,
          phone: p.phone,
          openingHours: p.openingHours,
          isPartner: p.isPartner,
          priorityListing: p.priorityListing,
        };
        await db
          .insert(pharmacies)
          .values({ id: p.id, createdAt: p.createdAt, ...set })
          .onConflictDoUpdate({ target: pharmacies.id, set });
      },
      async list() {
        const rows = await db
          .select()
          .from(pharmacies)
          .orderBy(asc(pharmacies.createdAt), asc(pharmacies.id));
        return rows.map(toPharmacy);
      },
      async setStock(row) {
        await db
          .insert(pharmacyStock)
          .values(row)
          .onConflictDoUpdate({
            target: [pharmacyStock.pharmacyId, pharmacyStock.drugBrandId],
            set: { inStock: row.inStock, updatedAt: row.updatedAt },
          });
      },
      async setStockMany(rows) {
        await db.transaction(async (tx) => {
          for (let i = 0; i < rows.length; i += 500) {
            await tx
              .insert(pharmacyStock)
              .values(rows.slice(i, i + 500))
              .onConflictDoUpdate({
                target: [pharmacyStock.pharmacyId, pharmacyStock.drugBrandId],
                set: { inStock: sql`excluded.in_stock`, updatedAt: sql`excluded.updated_at` },
              });
          }
        });
      },
      async stockOf(pharmacyId) {
        return db
          .select()
          .from(pharmacyStock)
          .where(eq(pharmacyStock.pharmacyId, pharmacyId))
          .orderBy(asc(pharmacyStock.drugBrandId));
      },
      async stockForDrug(drugBrandId) {
        return db
          .select()
          .from(pharmacyStock)
          .where(eq(pharmacyStock.drugBrandId, drugBrandId))
          .orderBy(asc(pharmacyStock.pharmacyId));
      },
    },
    orders: {
      async create(order, rows) {
        await db.transaction(async (tx) => {
          await tx.insert(pharmacyOrders).values(order);
          if (rows.length) await tx.insert(pharmacyOrderItems).values(rows);
        });
      },
      async findById(id) {
        const rows = await db.select().from(pharmacyOrders).where(eq(pharmacyOrders.id, id));
        const [found] = await withItems(rows);
        return found ?? null;
      },
      async listForCustomer(userId, limit) {
        return withItems(
          await db
            .select()
            .from(pharmacyOrders)
            .where(eq(pharmacyOrders.customerUserId, userId))
            .orderBy(desc(pharmacyOrders.createdAt), desc(pharmacyOrders.id))
            .limit(limit),
        );
      },
      async listForPharmacy(pharmacyId, limit) {
        return withItems(
          await db
            .select()
            .from(pharmacyOrders)
            .where(eq(pharmacyOrders.pharmacyId, pharmacyId))
            .orderBy(desc(pharmacyOrders.createdAt), desc(pharmacyOrders.id))
            .limit(limit),
        );
      },
      async listOpenForPharmacy(pharmacyId) {
        return withItems(
          await db
            .select()
            .from(pharmacyOrders)
            .where(
              and(
                eq(pharmacyOrders.pharmacyId, pharmacyId),
                inArray(pharmacyOrders.status, [
                  'REQUESTED',
                  'AWAITING_CUSTOMER',
                  'ACCEPTED',
                  'OUT_FOR_DELIVERY',
                  'READY_FOR_PICKUP',
                ]),
              ),
            )
            .orderBy(desc(pharmacyOrders.createdAt), desc(pharmacyOrders.id)),
        );
      },
      async update(id, from, patch, availability) {
        return db.transaction(async (tx) => {
          const [r] = await tx
            .update(pharmacyOrders)
            .set(patch)
            .where(and(eq(pharmacyOrders.id, id), inArray(pharmacyOrders.status, from)))
            .returning();
          if (!r) return null;
          for (const a of availability ?? []) {
            await tx
              .update(pharmacyOrderItems)
              .set({ available: a.available })
              .where(
                and(
                  eq(pharmacyOrderItems.orderId, id),
                  eq(pharmacyOrderItems.drugBrandId, a.drugBrandId),
                ),
              );
          }
          return toOrder(r);
        });
      },
      async incrementCodeAttempts(id, from, maxAttempts, lockUntil) {
        const [r] = await db
          .update(pharmacyOrders)
          .set({
            codeAttempts: sql`${pharmacyOrders.codeAttempts} + 1`,
            // Set in the same write as the last allowed attempt, so no request sees the cap
            // reached without a lock time.
            codeLockedUntil: sql`CASE WHEN ${pharmacyOrders.codeAttempts} + 1 >= ${maxAttempts} THEN ${lockUntil.toISOString()}::timestamptz ELSE ${pharmacyOrders.codeLockedUntil} END`,
          })
          .where(
            and(
              eq(pharmacyOrders.id, id),
              inArray(pharmacyOrders.status, from),
              lt(pharmacyOrders.codeAttempts, maxAttempts),
            ),
          )
          .returning({ codeAttempts: pharmacyOrders.codeAttempts });
        return r ? r.codeAttempts : null;
      },
      async listExpired(now) {
        const rows = await db
          .select()
          .from(pharmacyOrders)
          .where(
            and(
              inArray(pharmacyOrders.status, [
                'REQUESTED',
                'AWAITING_CUSTOMER',
                'OUT_FOR_DELIVERY',
                'READY_FOR_PICKUP',
              ]),
              lte(pharmacyOrders.expiresAt, now),
            ),
          )
          .orderBy(asc(pharmacyOrders.createdAt), asc(pharmacyOrders.id));
        return rows.map(toOrder);
      },
      async listForPharmacySince(pharmacyId, since) {
        return withItems(
          await db
            .select()
            .from(pharmacyOrders)
            .where(
              and(eq(pharmacyOrders.pharmacyId, pharmacyId), gte(pharmacyOrders.createdAt, since)),
            )
            .orderBy(asc(pharmacyOrders.createdAt), asc(pharmacyOrders.id)),
        );
      },
      async listUnreminded(before) {
        const rows = await db
          .select()
          .from(pharmacyOrders)
          .where(
            and(
              eq(pharmacyOrders.status, 'REQUESTED'),
              isNull(pharmacyOrders.remindedAt),
              lte(pharmacyOrders.createdAt, before),
            ),
          )
          .orderBy(asc(pharmacyOrders.createdAt), asc(pharmacyOrders.id));
        return rows.map(toOrder);
      },
    },
    pharmacyStats: {
      async bump(rows) {
        // One row per key: Postgres refuses to update the same row twice in one statement.
        const merged = new Map<string, (typeof rows)[number]>();
        for (const r of rows) {
          const key = `${r.pharmacyId}|${r.day}|${r.drugBrandId}`;
          const m = merged.get(key);
          if (m) merged.set(key, { ...m, shown: m.shown + r.shown, missed: m.missed + r.missed });
          else merged.set(key, { ...r });
        }
        if (!merged.size) return;
        await db
          .insert(pharmacyDailyStats)
          .values([...merged.values()])
          .onConflictDoUpdate({
            target: [
              pharmacyDailyStats.pharmacyId,
              pharmacyDailyStats.day,
              pharmacyDailyStats.drugBrandId,
            ],
            set: {
              shown: sql`${pharmacyDailyStats.shown} + excluded.shown`,
              missed: sql`${pharmacyDailyStats.missed} + excluded.missed`,
            },
          });
      },
      async since(pharmacyId, fromDay) {
        return db
          .select()
          .from(pharmacyDailyStats)
          .where(
            and(
              eq(pharmacyDailyStats.pharmacyId, pharmacyId),
              gte(pharmacyDailyStats.day, fromDay),
            ),
          )
          .orderBy(asc(pharmacyDailyStats.day), asc(pharmacyDailyStats.drugBrandId));
      },
    },
    summaries: {
      async findById(id) {
        const [r] = await db.select().from(doctorSummaries).where(eq(doctorSummaries.id, id));
        return r
          ? {
              id: r.id,
              profileId: r.profileId,
              periodStart: r.periodStart,
              periodEnd: r.periodEnd,
              objectPath: r.objectPath,
              chargeId: r.chargeId,
              generatedAt: r.generatedAt,
            }
          : null;
      },
      async record(row) {
        const out = await db
          .insert(doctorSummaries)
          .values(row)
          .onConflictDoNothing()
          .returning({ id: doctorSummaries.id });
        return out.length > 0;
      },
    },
    settings: {
      async get(userId) {
        const [r] = await db
          .select()
          .from(accountSettings)
          .where(eq(accountSettings.userId, userId));
        return r ?? null;
      },
      async put(row) {
        await db
          .insert(accountSettings)
          .values(row)
          .onConflictDoUpdate({
            target: accountSettings.userId,
            set: {
              discreetSms: row.discreetSms,
              smsReminders: row.smsReminders,
              updatedAt: row.updatedAt,
            },
          });
      },
    },
    async eraseUser(userId) {
      await db.transaction(async (tx) => {
        const owned = await tx
          .select({ id: familyCircles.id })
          .from(familyCircles)
          .where(eq(familyCircles.ownerUserId, userId));
        // Profiles, prescriptions, doses and links follow by ON DELETE CASCADE.
        if (owned.length) {
          await tx.delete(familyCircles).where(
            inArray(
              familyCircles.id,
              owned.map((c) => c.id),
            ),
          );
        }
        await tx.delete(links).where(eq(links.userId, userId));
        await tx.delete(deviceTokens).where(eq(deviceTokens.userId, userId));
        // If this user owned a pharmacy, cancel its open orders so customers aren't stuck holding
        // open slots forever, and clear the store's contact phone along with ownerUserId.
        const ownedShops = await tx
          .select({ id: pharmacies.id })
          .from(pharmacies)
          .where(eq(pharmacies.ownerUserId, userId));
        if (ownedShops.length) {
          const shopIds = ownedShops.map((s) => s.id);
          await tx
            .update(pharmacyOrders)
            .set({
              status: 'CANCELLED',
              closeReason: 'STORE_CLOSED',
              closedAt: new Date(),
              expiresAt: null,
            })
            .where(
              and(
                inArray(pharmacyOrders.pharmacyId, shopIds),
                inArray(pharmacyOrders.status, [
                  'REQUESTED',
                  'AWAITING_CUSTOMER',
                  'ACCEPTED',
                  'OUT_FOR_DELIVERY',
                  'READY_FOR_PICKUP',
                ]),
              ),
            );
          await tx
            .update(pharmacies)
            .set({ ownerUserId: null, phone: null })
            .where(inArray(pharmacies.id, shopIds));
        }
        // The pharmacy keeps the order (what was sold), not who bought it or where they live.
        await tx
          .update(pharmacyOrders)
          .set({
            customerUserId: null,
            contactName: null,
            contactPhoneEnc: null,
            address: null,
            lat: null,
            lng: null,
            note: null,
          })
          .where(eq(pharmacyOrders.customerUserId, userId));
      });
    },
  };
}
