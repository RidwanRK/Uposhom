/**
 * Persistence for workstream B's domain (circles, profiles, prescriptions, doses). Same idea as
 * A's src/stores: an in-memory implementation for development and tests, and a Postgres one over
 * the Drizzle schema in packages/db. Nothing outside src/domain knows which is in use, and
 * test/domain-contract.ts holds both to the same behaviour.
 */
import type {
  DoseStatus,
  LinkRole,
  MealRelation,
  PrescriptionClinicalNotes,
  PrescriptionStructuredSummary,
} from '@uposhom/shared';

export interface MealAnchors {
  morning: string;
  noon: string;
  evening: string;
  night: string;
}

export interface CircleRecord {
  id: string;
  ownerUserId: string;
  createdAt: Date;
}

export interface ProfileRecord {
  id: string;
  circleId: string;
  /** Set when this is the signed-in user's own profile. */
  userId: string | null;
  name: string;
  relationship: string;
  age: number | null;
  allergies: string | null;
  mealTimes: MealAnchors;
  quietHours: { start: string; end: string } | null;
  /** Opaque Applink id from a Family Link verify. Never sent to the app. */
  subscriberId: string | null;
  smsTag: string | null;
  createdAt: Date;
}

export interface LinkRecord {
  id: string;
  userId: string;
  profileId: string;
  role: LinkRole;
  isSecondaryCaregiver: boolean;
  createdAt: Date;
}

export type PrescriptionStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED';

export interface PrescriptionRecord {
  id: string;
  profileId: string;
  status: PrescriptionStatus;
  startDate: string | null;
  createdBy: string | null;
  confirmedBy: string | null;
  confirmedAt: Date | null;
  /** When it was switched off. Null while its medicines are current. */
  stoppedAt: Date | null;
  /**
   * One medicine logged with "I just took it". It only holds that taken dose: it is left out of
   * every list of prescriptions and medicines below.
   */
  quickTake?: boolean;
  /** Read from a scanned prescription. Absent for medicines typed in by hand. */
  scanned?: boolean;
  clinicalNotes?: PrescriptionClinicalNotes | null;
  summary?: PrescriptionStructuredSummary | null;
  createdAt: Date;
}

export interface PrescriptionItemRecord {
  id: string;
  prescriptionId: string;
  position: number;
  brandName: string;
  strength: string | null;
  form: string | null;
  parsedPattern: string;
  mealRelation: MealRelation;
  /** 'HH:mm' per dose, picked by a person. Absent when the doses follow the profile's meals. */
  times?: string[];
  durationDays: number | null;
  pillCount: number | null;
  asNeeded: boolean;
  isCritical: boolean;
  courseEndsOn: string | null;
  refillDueOn: string | null;
}

export type DoseSlot = 'MORNING' | 'NOON' | 'EVENING' | 'NIGHT' | 'BEDTIME' | 'STAT';
export type DoseStage =
  'PENDING' | 'REMINDED' | 'REPEATED' | 'CAREGIVER_ALERTED' | 'SECONDARY_ALERTED' | 'CLOSED';

export interface DoseRecord {
  id: string;
  profileId: string;
  prescriptionItemId: string;
  idempotencyKey: string;
  courseDate: string;
  slot: DoseSlot;
  quantity: number;
  mealRelation: MealRelation;
  dueAt: Date;
  isCritical: boolean;
  status: DoseStatus;
  stage: DoseStage;
  snoozedUntil: Date | null;
  actedAt: Date | null;
  /**
   * Unanswered when its prescription was switched off. Left out of every list below (not of
   * findById), so it rings, alerts and counts for nothing.
   */
  onHold: boolean;
}

/** A dose with the medicine it is for, for timelines. */
export interface DoseView extends DoseRecord {
  brandName: string;
  strength: string | null;
  form: string | null;
}

export type DoseLogAction = 'TAKEN' | 'TAKEN_LATE' | 'SNOOZE' | 'SKIP' | 'MISSED';
export type ActionChannel = 'APP' | 'NOTIFICATION' | 'SMS' | 'CAREGIVER' | 'SYSTEM';

export interface DoseLogRecord {
  doseEventId: string;
  action: DoseLogAction;
  channel: ActionChannel;
  actorUserId: string | null;
  reason: string | null;
  at: Date;
}

export type EscalationLevel = 'PRIMARY' | 'SECONDARY';

export interface EscalationRecord {
  doseEventId: string;
  level: EscalationLevel;
  notifiedUserId: string | null;
  /** dose, level and caregiver: one alert each, even after a restart. */
  idempotencyKey: string;
  sentAt: Date;
  acknowledgedAt: Date | null;
  acknowledgedVia: ActionChannel | null;
}

export type ReportFlag = 'HIGH' | 'LOW' | 'NORMAL' | 'UNKNOWN';

export interface ReportRecord {
  id: string;
  profileId: string;
  title: string | null;
  /** YYYY-MM-DD when the printed date could be read. */
  reportDate: string | null;
  center: string | null;
  testType: string | null;
  createdBy: string | null;
  createdAt: Date;
}

export interface ReportValueRecord {
  testName: string;
  value: string;
  unit: string | null;
  printedRange: string | null;
  flag: ReportFlag;
  explanationBn: string | null;
}

export interface SymptomLogRecord {
  id: string;
  profileId: string;
  source: 'TEXT' | 'VOICE' | 'SMS';
  /** The journal's collected answers and, when finished, its summary. */
  data: Record<string, unknown>;
  redFlag: boolean;
  loggedAt: Date;
}

export interface PharmacyRecord {
  id: string;
  ownerUserId: string | null;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  openingHours: string | null;
  isPartner: boolean;
  priorityListing: boolean;
  createdAt: Date;
}

export interface StockRecord {
  pharmacyId: string;
  drugBrandId: string;
  inStock: boolean;
  updatedAt: Date;
}

export type OrderStatus =
  | 'REQUESTED'
  | 'AWAITING_CUSTOMER'
  | 'ACCEPTED'
  | 'OUT_FOR_DELIVERY'
  | 'READY_FOR_PICKUP'
  | 'DELIVERED'
  | 'COLLECTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'FAILED';

/** A medicine order to one pharmacy. Money is whole paisa. */
export interface OrderRecord {
  id: string;
  code: string;
  pharmacyId: string;
  customerUserId: string | null;
  prescriptionId: string | null;
  fulfilment: 'DELIVERY' | 'PICKUP';
  status: OrderStatus;
  itemsTotalPaisa: number;
  deliveryFeePaisa: number;
  distanceKm: number | null;
  contactName: string | null;
  /** A's AES-GCM encryption of the customer's number. */
  contactPhoneEnc: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  note: string | null;
  handoverCode: string;
  codeAttempts: number;
  /** Set when the attempts run out: no code is checked until then, and the count then resets. */
  codeLockedUntil: Date | null;
  closeReason: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  remindedAt: Date | null;
  respondedAt: Date | null;
  dispatchedAt: Date | null;
  closedAt: Date | null;
}

export interface OrderItemRecord {
  orderId: string;
  position: number;
  drugBrandId: string;
  nameEn: string;
  nameBn: string;
  strength: string;
  form: string;
  unitPricePaisa: number;
  qty: number;
  available: boolean | null;
}

/** One day's count of how often a store was shown ('' drug) or shown for a medicine. */
export interface PharmacyStatRow {
  pharmacyId: string;
  /** Dhaka date, YYYY-MM-DD. */
  day: string;
  drugBrandId: string;
  shown: number;
  missed: number;
}

/** What a status change may set besides the status. */
export type OrderPatch = Partial<
  Pick<
    OrderRecord,
    | 'itemsTotalPaisa'
    | 'codeAttempts'
    | 'codeLockedUntil'
    | 'closeReason'
    | 'expiresAt'
    | 'remindedAt'
    | 'respondedAt'
    | 'dispatchedAt'
    | 'closedAt'
  >
> & { status?: OrderStatus };

export interface SettingsRecord {
  userId: string;
  discreetSms: boolean;
  smsReminders: boolean;
  updatedAt: Date;
}

export type NoticeType = 'REFILL_DUE' | 'FOLLOW_UP' | 'WEEKLY_DIGEST';

export interface NoticeRecord {
  id: string;
  userId: string;
  profileId: string;
  type: NoticeType;
  title: string;
  body: string;
  /** Once-only key, e.g. `refill:<item>:<user>`. */
  ref: string;
  createdAt: Date;
  acknowledgedAt: Date | null;
}

export interface TraceRecord {
  id: string;
  userId: string | null;
  profileId: string | null;
  /** APP, SMS or VOICE. */
  channel: string;
  rootAgent: string;
  /** Kept short and free of personal data by the writer. */
  inputPreview: string | null;
  handoffs: Array<{ from: string; to: string }>;
  toolCalls: Array<{ name: string; durationMs: number }>;
  durationMs: number;
  createdAt: Date;
}

export interface AuditRecord {
  actorUserId: string | null;
  action: string;
  subjectType: string;
  subjectId: string;
  profileId: string | null;
  detail: Record<string, unknown> | null;
  at: Date;
}

/** A doctor summary someone has paid for (or opened on Premium): reopening it costs nothing. */
export interface DoctorSummaryRecord {
  /** The summary's id: the journal entry it was built from, or one per profile per day. */
  id: string;
  profileId: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;
  /** Where the PDF is stored. Empty until object storage (R2) exists: the phone renders it. */
  objectPath: string;
  chargeId: string | null;
  generatedAt: Date;
}

export type AppointmentState = 'PENDING' | 'REMINDED' | 'DONE' | 'CANCELLED';

export interface AppointmentRecord {
  id: string;
  profileId: string;
  title: string;
  dueAt: Date;
  reminderState: AppointmentState;
  createdAt: Date;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  expoToken: string;
  platform: string;
  createdAt: Date;
  lastSeenAt: Date;
}

/** A family member's own phone, connected with a one-time code (see members.ts). */
export interface MemberDeviceRecord {
  /** `mdv_...`: also the principal id the phone acts as. */
  id: string;
  profileId: string;
  createdBy: string | null;
  /** Other profiles this phone may see (read only). */
  alsoSees: string[];
  /** SHA-256 of the pairing code; null once used. */
  pairHash: string | null;
  pairExpiresAt: Date | null;
  refreshHash: string | null;
  refreshExpiresAt: Date | null;
  pairedAt: Date | null;
  lastSeenAt: Date | null;
  createdAt: Date;
}

export interface InviteRecord {
  id: string;
  profileId: string;
  invitedBy: string | null;
  /** A's keyed hash of the normalised number. The number itself is never stored. */
  phoneKey: string;
  role: LinkRole;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedBy: string | null;
}

export interface DosePatch {
  status: DoseStatus;
  stage?: DoseStage;
  snoozedUntil?: Date | null;
  actedAt?: Date | null;
}

export interface DomainStore {
  circles: {
    findByOwner(userId: string): Promise<CircleRecord | null>;
    findById(id: string): Promise<CircleRecord | null>;
    /** Creates the circle and the owner's own profile, with an ADMIN link, in one go. */
    createWithSelf(input: {
      circle: CircleRecord;
      self: ProfileRecord;
      link: LinkRecord;
    }): Promise<void>;
  };
  profiles: {
    findById(id: string): Promise<ProfileRecord | null>;
    /** Profiles the user has a link to, with their role on each, oldest first. */
    listForUser(userId: string): Promise<Array<{ profile: ProfileRecord; role: LinkRole }>>;
    countInCircle(circleId: string): Promise<number>;
    create(profile: ProfileRecord, link: LinkRecord): Promise<void>;
    update(
      id: string,
      patch: Partial<
        Pick<
          ProfileRecord,
          'name' | 'relationship' | 'age' | 'allergies' | 'mealTimes' | 'quietHours'
        >
      >,
    ): Promise<ProfileRecord | null>;
    roleOf(userId: string, profileId: string): Promise<LinkRole | null>;
    /** Deletes a family member's profile with everything under it (medicines, doses, links...). */
    remove(id: string): Promise<void>;
    /** Profiles whose own phone has this subscriber id (Family Link). */
    findBySubscriberId(subscriberId: string): Promise<ProfileRecord[]>;
    /**
     * Family Link: binds the dependent's own phone to the profile (the subscriber id exactly as
     * Applink returned it, and the number encrypted), or clears it with null. False when no such
     * profile exists.
     */
    setOwnPhone(
      id: string,
      phone: { subscriberId: string; phoneEnc: string } | null,
    ): Promise<boolean>;
    /** Links another user to a profile (an accepted invite, or a caregiver added by the admin). */
    addLink(link: LinkRecord): Promise<void>;
    /** Everyone linked to the profile, oldest link first. */
    linksOf(profileId: string): Promise<LinkRecord[]>;
  };
  links: {
    findById(id: string): Promise<LinkRecord | null>;
    setRole(id: string, role: LinkRole): Promise<LinkRecord | null>;
    /** Marks this link the profile's secondary caregiver and clears the flag on every other. */
    setSecondary(profileId: string, linkId: string): Promise<void>;
    remove(id: string): Promise<boolean>;
  };
  invites: {
    /** False when an open invite for that number to that profile exists already. */
    create(invite: InviteRecord): Promise<boolean>;
    /** Open, unexpired invites for this phone key, oldest first. */
    openForPhone(phoneKey: string, now: Date): Promise<InviteRecord[]>;
    openForProfile(profileId: string, now: Date): Promise<InviteRecord[]>;
    /**
     * Turns the invite into a link, atomically. False when it was accepted already, or the user
     * is linked to the profile already (the invite is then closed without a second link).
     */
    accept(inviteId: string, link: LinkRecord, at: Date): Promise<boolean>;
  };
  memberDevices: {
    create(device: MemberDeviceRecord): Promise<void>;
    findById(id: string): Promise<MemberDeviceRecord | null>;
    /** The unused code's device, whatever its expiry (the caller checks it). */
    findByPairHash(hash: string): Promise<MemberDeviceRecord | null>;
    findByRefreshHash(hash: string): Promise<MemberDeviceRecord | null>;
    /** Every phone (connected or waiting for its code) of this profile, oldest first. */
    listForProfile(profileId: string): Promise<MemberDeviceRecord[]>;
    /**
     * Uses the code: clears it and sets the first refresh token, atomically. False when the code
     * was used already (two phones typing the same code at once).
     */
    pair(
      id: string,
      pairHash: string,
      refreshHash: string,
      refreshExpiresAt: Date,
      at: Date,
    ): Promise<boolean>;
    /** Replaces the refresh hash if it is still `oldHash`. False otherwise (a reused token). */
    rotate(
      id: string,
      oldHash: string,
      newHash: string,
      expiresAt: Date,
      at: Date,
    ): Promise<boolean>;
    setAlsoSees(id: string, alsoSees: string[]): Promise<void>;
    remove(id: string): Promise<void>;
    /** Unused codes of this profile, so a new code replaces the old one. */
    removePending(profileId: string): Promise<void>;
  };
  prescriptions: {
    findById(id: string): Promise<PrescriptionRecord | null>;
    /**
     * Saves a confirmed prescription with its items and doses in one transaction. When
     * `prescription.id` is an existing DRAFT it is confirmed in place (its old draft items are
     * replaced). Doses whose idempotency key already exists are left alone.
     */
    saveConfirmed(input: {
      prescription: PrescriptionRecord;
      items: PrescriptionItemRecord[];
      doses: DoseRecord[];
    }): Promise<void>;
    /** The profile's CONFIRMED prescriptions (no quick takes) with their items, newest first. */
    listConfirmed(
      profileId: string,
    ): Promise<Array<{ prescription: PrescriptionRecord; items: PrescriptionItemRecord[] }>>;
    /**
     * Switches a CONFIRMED prescription off or on, with its doses, in one transaction. Off: every
     * unanswered (SCHEDULED or SNOOZED) dose is put on hold. On: held doses due after `at` are
     * released; those that fell in the off period stay held for good. False when nothing changed
     * (it was in that state already, or is not a confirmed prescription).
     */
    setActive(id: string, active: boolean, at: Date): Promise<boolean>;
  };
  doses: {
    findById(id: string): Promise<DoseView | null>;
    /** Doses for a profile due in [from, to), oldest first. Held doses are left out. */
    listForProfile(profileId: string, from: Date, to: Date): Promise<DoseView[]>;
    /** Applies the patch and appends the log row, atomically. */
    applyAction(id: string, patch: DosePatch, log: DoseLogRecord): Promise<DoseRecord | null>;
    /**
     * Doses the ladder still has to look at: stage not CLOSED and due (or snoozed until) at or
     * before `now`. Oldest first, at most `limit`. Held doses are left out.
     */
    listOpen(now: Date, limit: number): Promise<DoseRecord[]>;
    /** Profiles with at least one dose due in [from, to). For the weekly digest. */
    profilesWithDoses(from: Date, to: Date): Promise<string[]>;
    /**
     * Compare-and-set for the ladder: applies the patch only if the dose is still at `from` (stage
     * and status) and not on hold, so two workers can never both act on one rung. Null when it had
     * moved on.
     */
    advance(
      id: string,
      from: Pick<DoseRecord, 'stage' | 'status'>,
      patch: DosePatch,
      log: DoseLogRecord | null,
    ): Promise<DoseRecord | null>;
  };
  devices: {
    /**
     * Registers a phone for push. A token already known moves to this user (the phone was signed
     * in to another account) and its last-seen time is refreshed.
     */
    upsert(device: DeviceRecord): Promise<void>;
    listForUser(userId: string): Promise<DeviceRecord[]>;
    /** Expo said the token is no longer registered (app removed, token rotated). */
    removeToken(expoToken: string): Promise<void>;
  };
  escalations: {
    /** Records an alert. False when one with the same idempotency key exists already. */
    record(row: Omit<EscalationRecord, 'acknowledgedAt' | 'acknowledgedVia'>): Promise<boolean>;
    forDose(doseEventId: string): Promise<EscalationRecord[]>;
    /** Acknowledges every open alert for the dose. Returns how many were open. */
    acknowledge(doseEventId: string, at: Date, via: ActionChannel): Promise<number>;
    /** Alerts sent to this user since the given time, newest first. */
    listForUser(userId: string, since: Date): Promise<EscalationRecord[]>;
  };
  notices: {
    /** False when a notice with the same ref exists already. */
    record(row: NoticeRecord): Promise<boolean>;
    /** Sent to this user since the given time, newest first. */
    listForUser(userId: string, since: Date): Promise<NoticeRecord[]>;
  };
  traces: {
    /** Written by workstream C's trace logger. */
    record(row: TraceRecord): Promise<void>;
    /** Newest first. */
    list(limit: number): Promise<TraceRecord[]>;
    /** Retention: deletes traces created before the cutoff. Returns how many went. */
    purgeBefore(cutoff: Date): Promise<number>;
  };
  audit: {
    record(row: AuditRecord): Promise<void>;
    /** Newest first; for tests and support. */
    listForActor(actorUserId: string): Promise<AuditRecord[]>;
    /** Newest first; for tests and support. */
    listForProfile(profileId: string): Promise<AuditRecord[]>;
    /** Retention: deletes entries recorded before the cutoff. Returns how many went. */
    purgeBefore(cutoff: Date): Promise<number>;
  };
  appointments: {
    create(row: AppointmentRecord): Promise<void>;
    /** Upcoming and recent ones for the profile, soonest first. */
    listForProfile(profileId: string, from: Date): Promise<AppointmentRecord[]>;
    /** PENDING appointments due in [from, to). */
    listPendingDue(from: Date, to: Date): Promise<AppointmentRecord[]>;
    /** Compare-and-set from PENDING. False when another run got there first. */
    markReminded(id: string): Promise<boolean>;
  };
  items: {
    /**
     * Items of the profile's CONFIRMED prescriptions confirmed since then, newest first. Those of
     * switched-off prescriptions are history too: `active` says whether the medicine is current.
     * Quick takes are left out. `scanned`: from a scanned prescription, not typed in by hand.
     */
    confirmedForProfile(
      profileId: string,
      since: Date,
    ): Promise<
      Array<{ item: PrescriptionItemRecord; confirmedAt: Date; active: boolean; scanned: boolean }>
    >;
    /**
     * Items of switched-on CONFIRMED prescriptions whose refill date falls in [fromDate, toDate]
     * (YYYY-MM-DD).
     */
    refillDueBetween(
      fromDate: string,
      toDate: string,
    ): Promise<Array<{ item: PrescriptionItemRecord; profileId: string }>>;
  };
  reports: {
    create(report: ReportRecord, values: ReportValueRecord[]): Promise<void>;
    findById(id: string): Promise<{ report: ReportRecord; values: ReportValueRecord[] } | null>;
    /** Newest first. */
    listForProfiles(profileIds: string[]): Promise<ReportRecord[]>;
  };
  symptoms: {
    record(log: SymptomLogRecord): Promise<void>;
    findById(id: string): Promise<SymptomLogRecord | null>;
    /** Newest first, at most `limit`. */
    listForProfile(profileId: string, limit: number): Promise<SymptomLogRecord[]>;
  };
  pharmacies: {
    findByOwner(userId: string): Promise<PharmacyRecord | null>;
    findById(id: string): Promise<PharmacyRecord | null>;
    /** Insert, or replace the row with the same id. */
    save(pharmacy: PharmacyRecord): Promise<void>;
    list(): Promise<PharmacyRecord[]>;
    setStock(row: StockRecord): Promise<void>;
    /** All or nothing. Each medicine at most once; the store's other medicines stay. */
    setStockMany(rows: StockRecord[]): Promise<void>;
    stockOf(pharmacyId: string): Promise<StockRecord[]>;
    stockForDrug(drugBrandId: string): Promise<StockRecord[]>;
  };
  orders: {
    create(order: OrderRecord, items: OrderItemRecord[]): Promise<void>;
    findById(id: string): Promise<{ order: OrderRecord; items: OrderItemRecord[] } | null>;
    /** Newest first, at most `limit`, with their items. */
    listForCustomer(
      userId: string,
      limit: number,
    ): Promise<Array<{ order: OrderRecord; items: OrderItemRecord[] }>>;
    listForPharmacy(
      pharmacyId: string,
      limit: number,
    ): Promise<Array<{ order: OrderRecord; items: OrderItemRecord[] }>>;
    /** All open (non-closed) orders for the pharmacy, newest first, uncapped. */
    listOpenForPharmacy(
      pharmacyId: string,
    ): Promise<Array<{ order: OrderRecord; items: OrderItemRecord[] }>>;
    /**
     * Compare-and-set: applies the patch only while the order is in one of `from`. Returns the
     * updated order, or null when it is not (another request or the sweep got there first).
     * `availability`, when given, sets each item's `available` by drug in the same transaction.
     */
    update(
      id: string,
      from: OrderStatus[],
      patch: OrderPatch,
      availability?: Array<{ drugBrandId: string; available: boolean }>,
    ): Promise<OrderRecord | null>;
    /**
     * Atomically increments `codeAttempts` while in `from` and below `maxAttempts`, and sets
     * `codeLockedUntil` to `lockUntil` in the same write when this attempt reaches the cap. Returns
     * the new attempt count, or null if the status changed or the cap was already reached.
     */
    incrementCodeAttempts(
      id: string,
      from: OrderStatus[],
      maxAttempts: number,
      lockUntil: Date,
    ): Promise<number | null>;
    /**
     * Open orders with a deadline (REQUESTED, AWAITING_CUSTOMER, OUT_FOR_DELIVERY,
     * READY_FOR_PICKUP) whose `expiresAt` is at or before `now`.
     */
    listExpired(now: Date): Promise<OrderRecord[]>;
    /** REQUESTED orders placed at or before `before` that have not been reminded about. */
    listUnreminded(before: Date): Promise<OrderRecord[]>;
    /** The store's orders placed at or after `since`, oldest first, with their items. */
    listForPharmacySince(
      pharmacyId: string,
      since: Date,
    ): Promise<Array<{ order: OrderRecord; items: OrderItemRecord[] }>>;
  };
  pharmacyStats: {
    /** Adds the counts to each row's day (creating it when needed). */
    bump(rows: PharmacyStatRow[]): Promise<void>;
    /** The store's rows from `fromDay` (YYYY-MM-DD) on. */
    since(pharmacyId: string, fromDay: string): Promise<PharmacyStatRow[]>;
  };
  settings: {
    get(userId: string): Promise<SettingsRecord | null>;
    put(row: SettingsRecord): Promise<void>;
  };
  summaries: {
    findById(id: string): Promise<DoctorSummaryRecord | null>;
    /** False when a row with that id exists already (nothing is changed). */
    record(row: DoctorSummaryRecord): Promise<boolean>;
  };
  /** Removes every circle the user owns (and so their profiles and doses) and their links. */
  eraseUser(userId: string): Promise<void>;
}
