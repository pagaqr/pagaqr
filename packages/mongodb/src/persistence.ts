import { randomUUID } from "node:crypto";
import type { ClientSession, Db, Filter } from "mongodb";
import type {
  ApplyResult,
  AttemptId,
  Centavos,
  Channel,
  ChargeAttempt,
  FulfillmentOrder,
  IncidentReason,
  OrderId,
  OrderTimelineEntry,
  PaymentIncident,
  PaymentState,
  PersistencePort,
  ReserveChargeResult,
  SettlingDecision,
} from "pagaqr";
import { COLLECTIONS, inTransaction, lock, next } from "./client.js";

interface AttemptDoc {
  _id: string;
  orderId: string;
  orderVersion: number;
  amount: number;
  channel: Channel;
  state: PaymentState;
  chargeId: string | null;
  phoneKey: string | null;
  expiresAt: Date;
  createdAt: Date;
  cancelled: boolean;
  /** The order, only while the attempt is active: its unique index admits one per order. */
  activeOrderId?: string;
}

interface ConfirmationDoc {
  _id: string;
  attemptId: string;
  transactionId: string;
  amount: number;
  confirmedAt: Date;
}

interface IncidentDoc {
  _id: number;
  attemptId: string | null;
  transactionId: string | null;
  reason: IncidentReason;
  recordedAt: Date;
}

interface FulfillmentDoc {
  _id: string;
  transactionId: string;
  amount: number;
  createdAt: Date;
  takenAt: Date | null;
  leaseUntil: Date | null;
  acknowledgedAt: Date | null;
}

interface TimelineDoc {
  orderId: string;
  seq: number;
  kind: OrderTimelineEntry["kind"];
  occurredAt: Date;
  channel: Channel | null;
  amount: number | null;
  orderVersion: number | null;
  reason: OrderTimelineEntry["reason"];
}

const ACTIVE: PaymentState[] = ["pending", "charge_issued", "charge_uncertain"];
const isActive = (doc: AttemptDoc) => ACTIVE.includes(doc.state) && !doc.cancelled;

const toAttempt = (doc: AttemptDoc): ChargeAttempt => ({
  attemptId: doc._id as AttemptId,
  orderId: doc.orderId as OrderId,
  orderVersion: Number(doc.orderVersion),
  amount: Number(doc.amount) as Centavos,
  channel: doc.channel,
  state: doc.state,
  chargeId: doc.chargeId,
  expiresAt: doc.expiresAt,
  createdAt: doc.createdAt,
  cancelled: doc.cancelled,
});

const isWholeLimit = (limit: { readonly max: number; readonly windowMs: number }) =>
  Number.isSafeInteger(limit.max) &&
  limit.max >= 1 &&
  Number.isSafeInteger(limit.windowMs) &&
  limit.windowMs >= 1;

// What the transactions take turns on. A reservation takes its order, then the phone, then the
// store; a settlement takes its order, then its transaction. Always in this order.
const ORDER = "order";
const PHONE = "phone";
const STORE = "store";
const TRANSACTION = "transaction";

/** The collections of one database, every operation bound to the caller's session. */
function collections(db: Db) {
  return {
    attempts: db.collection<AttemptDoc>(COLLECTIONS.attempts),
    events: db.collection<{ _id: string; receivedAt: Date }>(COLLECTIONS.events),
    confirmations: db.collection<ConfirmationDoc>(COLLECTIONS.confirmations),
    incidents: db.collection<IncidentDoc>(COLLECTIONS.incidents),
    resolutions: db.collection<{ _id: number; resolvedAt: Date }>(COLLECTIONS.resolutions),
    fulfillments: db.collection<FulfillmentDoc>(COLLECTIONS.fulfillments),
    timeline: db.collection<TimelineDoc>(COLLECTIONS.timeline),
  };
}
type Collections = ReturnType<typeof collections>;

interface Tx {
  readonly db: Db;
  readonly session: ClientSession;
  readonly c: Collections;
}

async function lockOrderOf(tx: Tx, attemptId: AttemptId): Promise<AttemptDoc | null> {
  const attempt = await tx.c.attempts.findOne({ _id: attemptId }, { session: tx.session });
  if (attempt) await lock(tx.db, tx.session, ORDER, attempt.orderId);
  return attempt;
}

async function trace(
  tx: Tx,
  orderId: string,
  kind: OrderTimelineEntry["kind"],
  at: Date,
  extra: { channel?: Channel; amount?: number; orderVersion?: number; reason?: string | null } = {},
): Promise<void> {
  const seq = await next(tx.db, tx.session, `timeline:${orderId}`);
  await tx.c.timeline.insertOne(
    {
      orderId,
      seq,
      kind,
      occurredAt: at,
      channel: extra.channel ?? null,
      amount: extra.amount ?? null,
      orderVersion: extra.orderVersion ?? null,
      reason: (extra.reason ?? null) as OrderTimelineEntry["reason"],
    },
    { session: tx.session },
  );
}

/** Traces `kind` for the order of the attempt, if the attempt exists. */
async function traceAttempt(
  tx: Tx,
  attemptId: string,
  kind: OrderTimelineEntry["kind"],
  at: Date,
  reason: string | null = null,
): Promise<void> {
  const attempt = await tx.c.attempts.findOne({ _id: attemptId }, { session: tx.session });
  if (attempt) await trace(tx, attempt.orderId, kind, at, { reason });
}

async function recordIncident(
  tx: Tx,
  attemptId: AttemptId | null,
  transactionId: string | null,
  reason: IncidentReason,
  at: Date,
  onlyUnconfirmed = false,
): Promise<boolean> {
  const { session } = tx;
  if (transactionId !== null) {
    if (onlyUnconfirmed && (await tx.c.confirmations.findOne({ transactionId }, { session })) !== null)
      return false;
    // The same money is already an incident.
    if ((await tx.c.incidents.findOne({ transactionId }, { session })) !== null) return false;
  }
  const id = await next(tx.db, session, "incidents");
  await tx.c.incidents.insertOne({ _id: id, attemptId, transactionId, reason, recordedAt: at }, { session });
  if (attemptId !== null) await traceAttempt(tx, attemptId, "incident_recorded", at, reason);
  return true;
}

/** Cancels the active attempt of the order: all of it, or those of a version older than `version`. */
async function cancelAttempts(tx: Tx, orderId: OrderId, version: number | null, at: Date) {
  const filter: Filter<AttemptDoc> = { orderId, state: { $in: ACTIVE }, cancelled: false };
  if (version !== null) filter.orderVersion = { $lt: version };
  const rows = await tx.c.attempts.find(filter, { session: tx.session }).toArray();
  if (rows.length === 0) return;
  await tx.c.attempts.updateMany(
    { _id: { $in: rows.map((row) => row._id) } },
    { $set: { state: "cancelled", cancelled: true }, $unset: { activeOrderId: "" } },
    { session: tx.session },
  );
  const reason = version === null ? "order_cancelled" : "order_changed";
  for (let n = 0; n < rows.length; n++) await trace(tx, orderId, "attempt_cancelled", at, { reason });
}

/**
 * Confirms the attempt, or records the incident, inside the caller's transaction. A confirmation
 * writes its fulfillment order in the same transaction. Every key it would write is checked first,
 * under the locks of its order and its transaction: a duplicate would abort the whole transaction.
 * If another transaction already confirmed the order, this one is real money paid twice: it is
 * kept as an incident, never lost.
 */
async function settle(
  tx: Tx,
  attemptId: AttemptId,
  decision: SettlingDecision,
  at: Date,
  recoveredChargeId?: string,
): Promise<ApplyResult> {
  const { session, c } = tx;
  if (decision.kind === "incident") {
    return (await recordIncident(tx, attemptId, decision.transactionId ?? null, decision.reason, at))
      ? "incident"
      : "duplicate";
  }
  const attempt = await lockOrderOf(tx, attemptId);
  await lock(tx.db, session, TRANSACTION, decision.transactionId);
  const charge = recoveredChargeId ?? null;
  const transition =
    attempt !== null &&
    !attempt.cancelled &&
    (attempt.state === "charge_issued" ||
      attempt.state === "charge_uncertain" ||
      (attempt.state === "pending" && charge !== null)) &&
    (charge === null || attempt.chargeId === null || attempt.chargeId === charge);
  const free =
    transition &&
    (await c.confirmations.findOne({ _id: attempt.orderId }, { session })) === null &&
    (await c.confirmations.findOne({ transactionId: decision.transactionId }, { session })) === null &&
    (await c.fulfillments.findOne({ transactionId: decision.transactionId }, { session })) === null &&
    (charge === null ||
      attempt.chargeId !== null ||
      (await c.attempts.findOne({ chargeId: charge, _id: { $ne: attemptId } }, { session })) === null);
  if (free) {
    const orderId = attempt.orderId;
    await c.attempts.updateOne(
      { _id: attemptId },
      { $set: { state: "paid", chargeId: attempt.chargeId ?? charge }, $unset: { activeOrderId: "" } },
      { session },
    );
    await c.confirmations.insertOne(
      {
        _id: orderId,
        attemptId,
        transactionId: decision.transactionId,
        amount: decision.amount,
        confirmedAt: at,
      },
      { session },
    );
    await c.fulfillments.insertOne(
      {
        _id: orderId,
        transactionId: decision.transactionId,
        amount: decision.amount,
        createdAt: at,
        takenAt: null,
        leaseUntil: null,
        acknowledgedAt: null,
      },
      { session },
    );
    await trace(tx, orderId, "payment_confirmed", at, { amount: decision.amount });
    // A notice that found no attempt kept this money aside. It now belongs to this order.
    const kept = await c.incidents
      .find({ transactionId: decision.transactionId, reason: "unknown_attempt" }, { session })
      .toArray();
    for (const incident of kept) {
      if ((await c.resolutions.findOne({ _id: incident._id }, { session })) !== null) continue;
      await c.resolutions.insertOne({ _id: incident._id, resolvedAt: at }, { session });
      await trace(tx, orderId, "incident_resolved", at, { reason: "unknown_attempt" });
    }
    return "confirmed";
  }
  if (recoveredChargeId !== undefined) {
    const conflict = await c.attempts.findOne(
      {
        $or: [
          { _id: attemptId, chargeId: { $type: "string", $ne: recoveredChargeId } },
          { _id: { $ne: attemptId }, chargeId: recoveredChargeId },
        ],
      },
      { session },
    );
    if (conflict !== null) {
      // A conflicting association is not evidence about the actual attempt.
      return (await recordIncident(tx, null, decision.transactionId, "unknown_attempt", at, true))
        ? "unknown_attempt"
        : "duplicate";
    }
  }
  const confirmed =
    attempt === null ? null : await c.confirmations.findOne({ _id: attempt.orderId }, { session });
  if (confirmed === null) {
    // The attempt expired, failed or was cancelled, and the money arrived anyway: never discarded.
    return (await recordIncident(tx, attemptId, decision.transactionId, "late_payment", at))
      ? "not_pending"
      : "duplicate";
  }
  if (confirmed.transactionId === decision.transactionId) return "already_confirmed";
  return (await recordIncident(tx, attemptId, decision.transactionId, "duplicate_payment", at))
    ? "duplicate_payment"
    : "duplicate";
}

/** Consumes a notice id once. False if it was already consumed. */
async function consumeNotice(tx: Tx, eventId: string, receivedAt: Date): Promise<boolean> {
  if ((await tx.c.events.findOne({ _id: eventId }, { session: tx.session })) !== null) return false;
  await tx.c.events.insertOne({ _id: eventId, receivedAt }, { session: tx.session });
  return true;
}

/**
 * The pagaqr persistence on the store's own MongoDB database, which must belong to a replica set
 * with a writable primary. Every write runs in one transaction of its own session, and every
 * guarantee is a unique index or a lock document written to commit.
 */
export function createMongoPersistence(db: Db): PersistencePort {
  const c = collections(db);
  const transaction = <T>(work: (tx: Tx) => Promise<T>) =>
    inTransaction(db, (session) => work({ db, session, c }));
  return {
    async getOrderTimeline(orderId): Promise<readonly OrderTimelineEntry[]> {
      const rows = await c.timeline.find({ orderId }).sort({ seq: 1 }).toArray();
      return rows.map((row) => ({
        kind: row.kind,
        occurredAt: row.occurredAt,
        channel: row.channel,
        amount: row.amount === null ? null : (Number(row.amount) as Centavos),
        orderVersion: row.orderVersion === null ? null : Number(row.orderVersion),
        reason: row.reason,
      }));
    },

    reserveCharge(input): Promise<ReserveChargeResult> {
      const { snapshot } = input;
      const limit = input.channel === "push" ? input.pushLimit : undefined;
      if (limit !== undefined) {
        if (input.phoneKey === undefined)
          return Promise.reject(new Error("A push limit needs the phone key it counts"));
        if (!isWholeLimit(limit))
          return Promise.reject(new Error("A push limit needs a positive whole max and window"));
      }
      const storeLimit = input.storeLimit;
      if (storeLimit !== undefined && !isWholeLimit(storeLimit))
        return Promise.reject(new Error("A store limit needs a positive whole max and window"));
      return transaction(async (tx): Promise<ReserveChargeResult> => {
        const { session } = tx;
        // The order's lock is taken even before its first attempt exists.
        await lock(db, session, ORDER, snapshot.orderId);
        // A cancelled order, or a newer version of it, cancels the active attempt. These writes
        // commit even when the reservation is refused below.
        if (snapshot.cancelled) {
          await cancelAttempts(tx, snapshot.orderId, null, input.now);
          return { reserved: false, reason: "order_cancelled" };
        }
        if ((await c.confirmations.findOne({ _id: snapshot.orderId }, { session })) !== null)
          return { reserved: false, reason: "order_already_paid" };
        await cancelAttempts(tx, snapshot.orderId, snapshot.version, input.now);
        // An attempt past its expiry, by the store's clock, no longer blocks: the gateway no longer
        // accepts its payment.
        const expired = await c.attempts
          .find(
            {
              orderId: snapshot.orderId,
              state: { $in: ACTIVE },
              cancelled: false,
              expiresAt: { $lte: input.now },
            },
            { session },
          )
          .toArray();
        if (expired.length > 0) {
          await c.attempts.updateMany(
            { _id: { $in: expired.map((row) => row._id) } },
            { $set: { state: "expired" }, $unset: { activeOrderId: "" } },
            { session },
          );
          for (let n = 0; n < expired.length; n++)
            await trace(tx, snapshot.orderId, "attempt_expired", input.now);
        }
        // Each limit counts the attempts reserved in the window that ends now, wherever it falls.
        if (limit !== undefined && input.phoneKey !== undefined) {
          await lock(db, session, PHONE, input.phoneKey);
          const sent = await c.attempts.countDocuments(
            { phoneKey: input.phoneKey, createdAt: { $gt: new Date(input.now.getTime() - limit.windowMs) } },
            { session },
          );
          if (sent >= limit.max) return { reserved: false, reason: "push_limit" };
        }
        if (storeLimit !== undefined) {
          await lock(db, session, STORE, "");
          const charged = await c.attempts.countDocuments(
            { createdAt: { $gt: new Date(input.now.getTime() - storeLimit.windowMs) } },
            { session },
          );
          if (charged >= storeLimit.max) return { reserved: false, reason: "store_limit" };
        }
        // The order already has its one active attempt.
        if ((await c.attempts.findOne({ activeOrderId: snapshot.orderId }, { session })) !== null)
          return { reserved: false, reason: "active_attempt" };
        const attempt: ChargeAttempt = {
          attemptId: randomUUID() as AttemptId,
          orderId: snapshot.orderId,
          orderVersion: snapshot.version,
          amount: snapshot.total,
          channel: input.channel,
          state: "pending",
          chargeId: null,
          expiresAt: input.expiresAt,
          createdAt: input.now,
          cancelled: false,
        };
        await c.attempts.insertOne(
          {
            _id: attempt.attemptId,
            orderId: attempt.orderId,
            orderVersion: attempt.orderVersion,
            amount: attempt.amount,
            channel: attempt.channel,
            state: "pending",
            chargeId: null,
            phoneKey: input.phoneKey ?? null,
            expiresAt: attempt.expiresAt,
            createdAt: attempt.createdAt,
            cancelled: false,
            activeOrderId: attempt.orderId,
          },
          { session },
        );
        await trace(tx, attempt.orderId, "attempt_reserved", attempt.createdAt, {
          channel: attempt.channel,
          amount: attempt.amount,
          orderVersion: attempt.orderVersion,
        });
        return { reserved: true, attempt };
      });
    },

    async recordChargeIssued(input): Promise<void> {
      await transaction(async (tx) => {
        const changed = await c.attempts.updateOne(
          { _id: input.attemptId, state: { $in: ["pending", "charge_uncertain"] } },
          { $set: { state: "charge_issued", chargeId: input.chargeId } },
          { session: tx.session },
        );
        if (changed.modifiedCount > 0) await traceAttempt(tx, input.attemptId, "charge_issued", new Date());
      });
    },

    async recordChargeUncertain(input): Promise<void> {
      await transaction(async (tx) => {
        const changed = await c.attempts.updateOne(
          { _id: input.attemptId, state: "pending" },
          { $set: { state: "charge_uncertain" } },
          { session: tx.session },
        );
        if (changed.modifiedCount > 0)
          await traceAttempt(tx, input.attemptId, "charge_uncertain", new Date());
      });
    },

    /** A definite rejection: no charge exists, so the attempt ends and the order may be charged again. */
    async recordChargeFailed(input): Promise<void> {
      await transaction(async (tx) => {
        const changed = await c.attempts.updateOne(
          { _id: input.attemptId, state: { $in: ACTIVE } },
          { $set: { state: "expired" }, $unset: { activeOrderId: "" } },
          { session: tx.session },
        );
        if (changed.modifiedCount > 0) await traceAttempt(tx, input.attemptId, "charge_failed", new Date());
      });
    },

    async findAttempt(query): Promise<ChargeAttempt | undefined> {
      const filter: Filter<AttemptDoc> =
        "attemptId" in query
          ? { _id: query.attemptId }
          : "chargeId" in query
            ? { chargeId: query.chargeId }
            : { orderId: query.orderId };
      // The current attempt wins: the active one, then the newest version. Time only breaks what
      // remains, because two attempts can share a millisecond and a store clock can go back.
      const rows = await c.attempts.find(filter).toArray();
      rows.sort(
        (a, b) =>
          Number(isActive(b)) - Number(isActive(a)) ||
          b.orderVersion - a.orderVersion ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      );
      const [row] = rows;
      return row ? toAttempt(row) : undefined;
    },

    async listAttemptsToReconcile(input): Promise<readonly ChargeAttempt[]> {
      // Keep one more grace window to retire a pending orphan after the grace elapses.
      const graceStart = new Date(input.now.getTime() - input.graceMs);
      const pendingExpiryFloor = new Date(input.now.getTime() - 2 * input.graceMs);
      const live: Filter<AttemptDoc>[] = [
        { state: { $in: ["charge_issued", "charge_uncertain"] } },
        { state: "expired", expiresAt: { $lte: input.now, $gt: graceStart } },
      ];
      if (input.pendingBefore !== undefined)
        live.push({
          state: "pending",
          createdAt: { $lte: input.pendingBefore },
          expiresAt: { $gt: pendingExpiryFloor },
        });
      const rows = await c.attempts
        .find({
          $or: [
            { cancelled: false, $or: live },
            { cancelled: true, expiresAt: { $gt: graceStart } },
          ],
        })
        .sort({ createdAt: 1, _id: 1 })
        .toArray();
      if (rows.length === 0) return [];
      const withIncident = new Set(
        (
          await c.incidents
            .find({ attemptId: { $in: rows.map((row) => row._id) } }, { projection: { attemptId: 1 } })
            .toArray()
        ).map((incident) => incident.attemptId),
      );
      return rows.filter((row) => !withIncident.has(row._id)).map(toAttempt);
    },

    async confirmedTransactionId(orderId): Promise<string | null> {
      return (await c.confirmations.findOne({ _id: orderId }))?.transactionId ?? null;
    },

    /** The notice id is recorded once; a replay changes nothing. */
    applyNotice(input): Promise<ApplyResult> {
      return transaction(async (tx) => {
        if (!(await consumeNotice(tx, input.eventId, input.receivedAt))) return "duplicate";
        return settle(tx, input.attemptId, input.decision, input.receivedAt);
      });
    },

    recordNotice(input): Promise<"recorded" | "duplicate"> {
      return transaction(async (tx) => {
        if (!(await consumeNotice(tx, input.eventId, input.receivedAt))) return "duplicate";
        if (input.incident !== undefined) {
          // Money already confirmed is not the store's to refund, even if the notice found no attempt.
          await lock(db, tx.session, TRANSACTION, input.incident.transactionId);
          const kept = await recordIncident(
            tx,
            null,
            input.incident.transactionId,
            input.incident.reason,
            input.receivedAt,
            true,
          );
          if (!kept) return "duplicate";
        }
        return "recorded";
      });
    },

    applyReconciliation(input): Promise<ApplyResult> {
      return transaction((tx) =>
        settle(tx, input.attemptId, input.decision, input.decidedAt, input.recoveredChargeId),
      );
    },

    async listIncidents(input): Promise<readonly PaymentIncident[]> {
      if (!Number.isSafeInteger(input.limit) || input.limit < 1) {
        return Promise.reject(new TypeError("The incident limit must be a positive whole number"));
      }
      const rows = await c.incidents
        .aggregate<IncidentDoc & { attempt: { orderId: string }[] }>([
          {
            $lookup: {
              from: COLLECTIONS.resolutions,
              localField: "_id",
              foreignField: "_id",
              as: "resolution",
            },
          },
          // A confirmed transaction is no refund candidate; it is filtered before the limit applies.
          {
            $lookup: {
              from: COLLECTIONS.confirmations,
              localField: "transactionId",
              foreignField: "transactionId",
              as: "confirmation",
            },
          },
          { $match: { resolution: { $size: 0 }, confirmation: { $size: 0 } } },
          { $sort: { _id: 1 } },
          { $limit: input.limit },
          {
            $lookup: {
              from: COLLECTIONS.attempts,
              localField: "attemptId",
              foreignField: "_id",
              as: "attempt",
            },
          },
        ])
        .toArray();
      return rows.map((row) => ({
        incidentId: String(row._id),
        reason: row.reason,
        orderId: (row.attempt[0]?.orderId ?? null) as OrderId | null,
        attemptId: row.attemptId as AttemptId | null,
        transactionId: row.transactionId,
        recordedAt: row.recordedAt,
      }));
    },

    async resolveIncident(input): Promise<void> {
      if (!/^[1-9]\d{0,17}$/.test(input.incidentId)) {
        return Promise.reject(new TypeError("Unknown incident id"));
      }
      const id = Number(input.incidentId);
      // The ids are counted from one: one past the safe integers was never handed out.
      if (!Number.isSafeInteger(id)) return;
      await transaction(async (tx) => {
        const incident = await c.incidents.findOne({ _id: id }, { session: tx.session });
        if (incident === null) return;
        // Resolving twice keeps the first resolution.
        if ((await c.resolutions.findOne({ _id: id }, { session: tx.session })) !== null) return;
        await c.resolutions.insertOne({ _id: id, resolvedAt: input.now }, { session: tx.session });
        if (incident.attemptId !== null)
          await traceAttempt(tx, incident.attemptId, "incident_resolved", input.now, incident.reason);
      });
    },

    takeFulfillmentOrders(input): Promise<readonly FulfillmentOrder[]> {
      const leaseUntil = new Date(input.now.getTime() + input.leaseMs);
      return transaction(async (tx) => {
        const { session } = tx;
        // Two consumers that read the same orders write the same documents: one of them conflicts
        // and starts over, and then sees the lease of the other.
        const taken = await c.fulfillments
          .find(
            { acknowledgedAt: null, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: input.now } }] },
            { session },
          )
          .sort({ createdAt: 1, _id: 1 })
          .limit(input.limit)
          .toArray();
        if (taken.length === 0) return [];
        for (const row of taken) {
          await c.fulfillments.updateOne(
            { _id: row._id },
            { $set: { leaseUntil, takenAt: row.takenAt ?? input.now } },
            { session },
          );
        }
        const orderIds = taken.map((row) => row._id);
        const confirmations = await c.confirmations.find({ _id: { $in: orderIds } }, { session }).toArray();
        const queued = await c.attempts
          .find({ _id: { $in: confirmations.map((row) => row.attemptId) }, state: "paid" }, { session })
          .toArray();
        if (queued.length > 0) {
          await c.attempts.updateMany(
            { _id: { $in: queued.map((row) => row._id) } },
            { $set: { state: "fulfillment_queued" } },
            { session },
          );
          for (const row of queued) await trace(tx, row.orderId, "fulfillment_queued", input.now);
        }
        return taken.map((row) => ({
          orderId: row._id as OrderId,
          transactionId: row.transactionId,
          amount: Number(row.amount) as Centavos,
        }));
      });
    },

    async acknowledgeFulfillment(input): Promise<void> {
      await transaction(async (tx) => {
        const changed = await c.fulfillments.updateOne(
          { _id: input.orderId, acknowledgedAt: null },
          { $set: { acknowledgedAt: input.now } },
          { session: tx.session },
        );
        if (changed.modifiedCount > 0) await trace(tx, input.orderId, "fulfillment_acknowledged", input.now);
      });
    },
  };
}

export type MongoPersistence = PersistencePort;
