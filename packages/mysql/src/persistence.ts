import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import type {
  ApplyResult,
  AttemptId,
  Centavos,
  Channel,
  ChargeAttempt,
  FulfillmentOrder,
  IncidentReason,
  OrderId,
  OrderSnapshot,
  OrderTimelineEntry,
  PaymentIncident,
  PaymentState,
  PersistencePort,
  ReserveChargeResult,
  SettlingDecision,
} from "pagaqr";
import {
  datetime,
  fromDatetime,
  inTransaction,
  isDuplicateKey,
  select,
  toDatetime,
  write,
} from "./client.js";

interface AttemptRow {
  attempt_id: string;
  order_id: string;
  order_version: number;
  amount: string;
  channel: Channel;
  state: PaymentState;
  charge_id: string | null;
  expires_at: string;
  created_at: string;
  cancelled: number | string;
}

// Amounts and ids are read as text: the driver's number for a BIGINT depends on the pool's options.
const attemptColumns = (a: string) =>
  [
    `${a}.attempt_id`,
    `${a}.order_id`,
    `${a}.order_version`,
    `CAST(${a}.amount AS CHAR) AS amount`,
    `${a}.channel`,
    `${a}.state`,
    `${a}.charge_id`,
    datetime(`${a}.expires_at`, "expires_at"),
    datetime(`${a}.created_at`, "created_at"),
    `${a}.cancelled`,
  ].join(", ");

const toAttempt = (row: AttemptRow): ChargeAttempt => ({
  attemptId: row.attempt_id as AttemptId,
  orderId: row.order_id as OrderId,
  orderVersion: Number(row.order_version),
  amount: Number(row.amount) as Centavos,
  channel: row.channel,
  state: row.state,
  chargeId: row.charge_id,
  expiresAt: fromDatetime(row.expires_at),
  createdAt: fromDatetime(row.created_at),
  cancelled: Number(row.cancelled) === 1,
});

const isWholeLimit = (limit: { readonly max: number; readonly windowMs: number }) =>
  Number.isSafeInteger(limit.max) &&
  limit.max >= 1 &&
  Number.isSafeInteger(limit.windowMs) &&
  limit.windowMs >= 1;

const ACTIVE = "('pending', 'charge_issued', 'charge_uncertain')";
const NOW = "UTC_TIMESTAMP(3)";

// What the transactions take turns on. A reservation takes its order, then the phone, then the
// store; a settlement takes its order, then its transaction. Always in this order, so no two
// operations wait on each other in a cycle.
const ORDER = 1;
const PHONE = 2;
const STORE = 3;
const TRANSACTION = 4;

/** Holds the row of `key` in `space` until the transaction ends, creating it if needed. */
async function lock(db: PoolConnection, space: number, key: string): Promise<void> {
  await db.query(
    "INSERT INTO pagaqr_locks (space, lock_key) VALUES (?, UNHEX(SHA2(?, 256))) ON DUPLICATE KEY UPDATE space = space",
    [space, key],
  );
}

async function lockOrderOf(db: PoolConnection, attemptId: AttemptId) {
  const [row] = await select<Pick<AttemptRow, "order_id" | "order_version">>(
    db,
    "SELECT order_id, order_version FROM pagaqr_attempts WHERE attempt_id = ?",
    [attemptId],
  );
  if (row) await lock(db, ORDER, row.order_id);
  return row;
}

async function trace(
  db: PoolConnection,
  orderId: string,
  kind: OrderTimelineEntry["kind"],
  at: Date | null,
  extra: { channel?: Channel; amount?: number; orderVersion?: number; reason?: string } = {},
): Promise<void> {
  await db.query(
    `INSERT INTO pagaqr_order_timeline (order_id, kind, channel, amount, order_version, reason, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ${at === null ? NOW : "?"})`,
    [
      orderId,
      kind,
      extra.channel ?? null,
      extra.amount ?? null,
      extra.orderVersion ?? null,
      extra.reason ?? null,
      ...(at === null ? [] : [toDatetime(at)]),
    ],
  );
}

/** Traces `kind` for the order of the attempt, if the attempt exists. */
async function traceAttempt(
  db: PoolConnection,
  attemptId: string,
  kind: OrderTimelineEntry["kind"],
  at: Date | null,
  reason: string | null = null,
): Promise<void> {
  await db.query(
    `INSERT INTO pagaqr_order_timeline (order_id, kind, reason, occurred_at)
     SELECT order_id, ?, ?, ${at === null ? NOW : "?"} FROM pagaqr_attempts WHERE attempt_id = ?`,
    [kind, reason, ...(at === null ? [] : [toDatetime(at)]), attemptId],
  );
}

async function recordIncident(
  db: PoolConnection,
  attemptId: AttemptId | null,
  transactionId: string | null,
  reason: IncidentReason,
  at: Date,
  onlyUnconfirmed = false,
): Promise<boolean> {
  if (onlyUnconfirmed && transactionId !== null) {
    const confirmed = await select(db, "SELECT 1 FROM pagaqr_confirmations WHERE transaction_id = ?", [
      transactionId,
    ]);
    if (confirmed.length > 0) return false;
  }
  try {
    await db.query(
      "INSERT INTO pagaqr_incidents (attempt_id, transaction_id, reason, recorded_at) VALUES (?, ?, ?, ?)",
      [attemptId, transactionId, reason, toDatetime(at)],
    );
  } catch (error) {
    // The same money is already an incident. InnoDB undid only the statement.
    if (isDuplicateKey(error)) return false;
    throw error;
  }
  if (attemptId !== null) await traceAttempt(db, attemptId, "incident_recorded", at, reason);
  return true;
}

/** Cancels the active attempt of the order: all of it, or those of a version older than `version`. */
async function cancelAttempts(db: PoolConnection, orderId: OrderId, version: number | null, at: Date | null) {
  const rows = await select<{ attempt_id: string }>(
    db,
    `SELECT attempt_id FROM pagaqr_attempts
     WHERE order_id = ? AND (? IS NULL OR order_version < ?) AND state IN ${ACTIVE} AND NOT cancelled`,
    [orderId, version, version],
  );
  if (rows.length === 0) return;
  await db.query("UPDATE pagaqr_attempts SET state = 'cancelled', cancelled = TRUE WHERE attempt_id IN (?)", [
    rows.map((row) => row.attempt_id),
  ]);
  const reason = version === null ? "order_cancelled" : "order_changed";
  for (let n = 0; n < rows.length; n++) await trace(db, orderId, "attempt_cancelled", at, { reason });
}

/** The store queries its order through the connection that holds the SDK's order lock. */
export type ReadMysqlOrderSnapshot = (
  db: Pick<PoolConnection, "query">,
  orderId: OrderId,
) => Promise<OrderSnapshot | undefined>;

function settlementConflict(
  current: OrderSnapshot | undefined,
  orderId: OrderId,
  version: number,
  amount: Centavos,
): "stale_order_version" | "late_payment" | "amount_short" | "amount_excess" | undefined {
  if (!current || current.orderId !== orderId || current.version !== version) return "stale_order_version";
  if (current.cancelled) return "late_payment";
  if (amount < current.total) return "amount_short";
  return amount > current.total ? "amount_excess" : undefined;
}

/**
 * Runs a store edit under the same order lock as reservation and confirmation. A store that
 * passes the replacement version cancels its obsolete attempts as part of the same edit.
 */
export function editUnpaidOrder(
  pool: Pool,
  orderId: OrderId,
  edit: (db: Pick<PoolConnection, "query">) => Promise<boolean>,
  replacement?: Pick<OrderSnapshot, "version" | "cancelled">,
): Promise<boolean> {
  return inTransaction(pool, async (db) => {
    // The store can accept edits before its first payment startup has run the SDK migrations.
    const tables = await select<{ name: string }>(
      db,
      `SELECT LOWER(table_name) AS name FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name IN ('pagaqr_locks', 'pagaqr_confirmations')`,
    );
    const migrated = tables.length === 2;
    if (migrated) {
      await lock(db, ORDER, orderId);
      const paid = await select(db, "SELECT 1 FROM pagaqr_confirmations WHERE order_id = ?", [orderId]);
      if (paid.length > 0) return false;
    }
    const changed = await edit(db);
    if (changed && replacement && migrated)
      await cancelAttempts(db, orderId, replacement.cancelled ? null : replacement.version, null);
    return changed;
  });
}

/**
 * Confirms the attempt, or records the incident, inside the caller's transaction. A confirmation
 * writes its fulfillment order in the same transaction. If another transaction already confirmed
 * the order, this one is real money paid twice: it is kept as an incident, never lost.
 */
async function settle(
  db: PoolConnection,
  attemptId: AttemptId,
  decision: SettlingDecision,
  at: Date,
  readOrderSnapshot?: ReadMysqlOrderSnapshot,
  recoveredChargeId?: string,
): Promise<ApplyResult> {
  if (decision.kind === "incident") {
    return (await recordIncident(db, attemptId, decision.transactionId ?? null, decision.reason, at))
      ? "incident"
      : "duplicate";
  }
  const attempt = await lockOrderOf(db, attemptId);
  await lock(db, TRANSACTION, decision.transactionId);
  // The store's order is read again under the order lock an edit also takes.
  if (attempt && readOrderSnapshot) {
    const id = attempt.order_id as OrderId;
    const reason = settlementConflict(
      await readOrderSnapshot(db, id),
      id,
      Number(attempt.order_version),
      decision.amount,
    );
    if (reason) {
      if (!(await recordIncident(db, attemptId, decision.transactionId, reason, at, true)))
        return "duplicate";
      return reason === "late_payment" ? "not_pending" : reason;
    }
  }
  // The savepoint undoes the attempt's transition and both confirmation writes together, never the
  // caller's earlier writes, if the order or the transaction turns out to be confirmed already.
  await db.query("SAVEPOINT confirmation");
  let confirmedOrderId: string | undefined;
  try {
    const charge = recoveredChargeId ?? null;
    // The transition and its guard are one statement: the row is re-checked under its own lock.
    const changed = await write(
      db,
      `UPDATE pagaqr_attempts SET state = 'paid', charge_id = COALESCE(charge_id, ?)
       WHERE attempt_id = ? AND NOT cancelled
         AND (state IN ('charge_issued', 'charge_uncertain') OR (state = 'pending' AND ? IS NOT NULL))
         AND (? IS NULL OR charge_id IS NULL OR charge_id = ?)`,
      [charge, attemptId, charge, charge, charge],
    );
    const [paid] =
      changed === 1
        ? await select<{ order_id: string }>(
            db,
            "SELECT order_id FROM pagaqr_attempts WHERE attempt_id = ?",
            [attemptId],
          )
        : [];
    if (paid !== undefined) {
      await db.query(
        `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
         VALUES (?, ?, ?, ?, ?)`,
        [paid.order_id, attemptId, decision.transactionId, decision.amount, toDatetime(at)],
      );
      await db.query(
        `INSERT INTO pagaqr_fulfillments (order_id, transaction_id, amount, created_at)
         VALUES (?, ?, ?, ?)`,
        [paid.order_id, decision.transactionId, decision.amount, toDatetime(at)],
      );
      confirmedOrderId = paid.order_id;
    }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    confirmedOrderId = undefined;
  }
  if (confirmedOrderId !== undefined) {
    await db.query("RELEASE SAVEPOINT confirmation");
    await trace(db, confirmedOrderId, "payment_confirmed", at, { amount: decision.amount });
    // A notice that found no attempt kept this money aside. It now belongs to this order.
    const kept = await select<{ incident_id: string }>(
      db,
      `SELECT CAST(i.incident_id AS CHAR) AS incident_id FROM pagaqr_incidents i
       WHERE i.transaction_id = ? AND i.reason = 'unknown_attempt'
         AND NOT EXISTS (SELECT 1 FROM pagaqr_incident_resolutions r WHERE r.incident_id = i.incident_id)`,
      [decision.transactionId],
    );
    for (const { incident_id } of kept) {
      await db.query("INSERT INTO pagaqr_incident_resolutions (incident_id, resolved_at) VALUES (?, ?)", [
        incident_id,
        toDatetime(at),
      ]);
      await trace(db, confirmedOrderId, "incident_resolved", at, { reason: "unknown_attempt" });
    }
    return "confirmed";
  }
  await db.query("ROLLBACK TO SAVEPOINT confirmation");
  if (recoveredChargeId !== undefined) {
    const conflict = await select(
      db,
      `SELECT 1 FROM pagaqr_attempts
       WHERE (attempt_id = ? AND charge_id <> ?) OR (attempt_id <> ? AND charge_id = ?)`,
      [attemptId, recoveredChargeId, attemptId, recoveredChargeId],
    );
    if (conflict.length > 0) {
      // A conflicting association is not evidence about the actual attempt.
      return (await recordIncident(db, null, decision.transactionId, "unknown_attempt", at, true))
        ? "unknown_attempt"
        : "duplicate";
    }
  }
  const [confirmed] = await select<{ transaction_id: string }>(
    db,
    `SELECT c.transaction_id FROM pagaqr_confirmations c
     JOIN pagaqr_attempts a ON a.order_id = c.order_id WHERE a.attempt_id = ?`,
    [attemptId],
  );
  if (confirmed === undefined) {
    // The attempt expired, failed or was cancelled, and the money arrived anyway: never discarded.
    return (await recordIncident(db, attemptId, decision.transactionId, "late_payment", at))
      ? "not_pending"
      : "duplicate";
  }
  if (confirmed.transaction_id === decision.transactionId) return "already_confirmed";
  return (await recordIncident(db, attemptId, decision.transactionId, "duplicate_payment", at))
    ? "duplicate_payment"
    : "duplicate";
}

/** Consumes a notice id once. False if it was already consumed. */
async function consumeNotice(db: PoolConnection, eventId: string, receivedAt: Date): Promise<boolean> {
  try {
    await db.query("INSERT INTO pagaqr_events (event_id, received_at) VALUES (?, ?)", [
      eventId,
      toDatetime(receivedAt),
    ]);
    return true;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
}

/**
 * The pagaqr persistence on the store's own mysql2 pool, over InnoDB. Every write runs in one
 * transaction on one connection, and every guarantee is a key or a lock held to commit.
 */
export function createMysqlPersistence(
  pool: Pool,
  options: { readonly readOrderSnapshot?: ReadMysqlOrderSnapshot } = {},
): PersistencePort {
  return {
    async getOrderTimeline(orderId): Promise<readonly OrderTimelineEntry[]> {
      const rows = await select<{
        kind: OrderTimelineEntry["kind"];
        occurred_at: string;
        channel: Channel | null;
        amount: string | null;
        order_version: number | null;
        reason: OrderTimelineEntry["reason"];
      }>(
        pool,
        `SELECT kind, ${datetime("occurred_at", "occurred_at")}, channel, CAST(amount AS CHAR) AS amount,
                order_version, reason
         FROM pagaqr_order_timeline WHERE order_id = ? ORDER BY entry_id`,
        [orderId],
      );
      return rows.map((row) => ({
        kind: row.kind,
        occurredAt: fromDatetime(row.occurred_at),
        channel: row.channel,
        amount: row.amount === null ? null : (Number(row.amount) as Centavos),
        orderVersion: row.order_version === null ? null : Number(row.order_version),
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
      return inTransaction(pool, async (db): Promise<ReserveChargeResult> => {
        // The order's row is locked even before its first attempt exists.
        await lock(db, ORDER, snapshot.orderId);
        const current = options.readOrderSnapshot
          ? await options.readOrderSnapshot(db, snapshot.orderId)
          : snapshot;
        if (!current || current.orderId !== snapshot.orderId)
          return { reserved: false, reason: "order_changed" };
        // A cancelled order, or a newer version of it, cancels the active attempt. These writes
        // commit even when the reservation is refused below.
        if (current.cancelled) {
          await cancelAttempts(db, snapshot.orderId, null, input.now);
          return { reserved: false, reason: "order_cancelled" };
        }
        if (current.version !== snapshot.version || current.total !== snapshot.total)
          return { reserved: false, reason: "order_changed" };
        if (snapshot.cancelled) return { reserved: false, reason: "order_cancelled" };
        const paid = await select(db, "SELECT 1 FROM pagaqr_confirmations WHERE order_id = ?", [
          snapshot.orderId,
        ]);
        if (paid.length > 0) return { reserved: false, reason: "order_already_paid" };
        await cancelAttempts(db, snapshot.orderId, snapshot.version, input.now);
        // An attempt past its expiry no longer blocks: the gateway no longer accepts its payment.
        const expired = await select<{ attempt_id: string }>(
          db,
          `SELECT attempt_id FROM pagaqr_attempts
           WHERE order_id = ? AND state IN ${ACTIVE} AND NOT cancelled AND expires_at <= ?`,
          [snapshot.orderId, toDatetime(input.now)],
        );
        if (expired.length > 0) {
          await db.query("UPDATE pagaqr_attempts SET state = 'expired' WHERE attempt_id IN (?)", [
            expired.map((row) => row.attempt_id),
          ]);
          for (let n = 0; n < expired.length; n++)
            await trace(db, snapshot.orderId, "attempt_expired", input.now);
        }
        // Each limit counts the attempts reserved in the window that ends now, wherever it falls.
        if (limit !== undefined && input.phoneKey !== undefined) {
          await lock(db, PHONE, input.phoneKey);
          const [sent] = await select<{ n: number | string }>(
            db,
            "SELECT COUNT(*) AS n FROM pagaqr_attempts WHERE phone_key = ? AND created_at > ?",
            [input.phoneKey, toDatetime(new Date(input.now.getTime() - limit.windowMs))],
          );
          if (Number(sent?.n ?? 0) >= limit.max) return { reserved: false, reason: "push_limit" };
        }
        if (storeLimit !== undefined) {
          await lock(db, STORE, "");
          const [charged] = await select<{ n: number | string }>(
            db,
            "SELECT COUNT(*) AS n FROM pagaqr_attempts WHERE created_at > ?",
            [toDatetime(new Date(input.now.getTime() - storeLimit.windowMs))],
          );
          if (Number(charged?.n ?? 0) >= storeLimit.max) return { reserved: false, reason: "store_limit" };
        }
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
        try {
          await db.query(
            `INSERT INTO pagaqr_attempts
               (attempt_id, order_id, order_version, amount, channel, state, phone_key, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              attempt.attemptId,
              attempt.orderId,
              attempt.orderVersion,
              attempt.amount,
              attempt.channel,
              input.phoneKey ?? null,
              toDatetime(attempt.expiresAt),
              toDatetime(attempt.createdAt),
            ],
          );
        } catch (error) {
          // The order already has its one active attempt; InnoDB undid only this insert.
          if (isDuplicateKey(error)) return { reserved: false, reason: "active_attempt" };
          throw error;
        }
        await trace(db, attempt.orderId, "attempt_reserved", attempt.createdAt, {
          channel: attempt.channel,
          amount: attempt.amount,
          orderVersion: attempt.orderVersion,
        });
        return { reserved: true, attempt };
      });
    },

    async recordChargeIssued(input): Promise<void> {
      await inTransaction(pool, async (db) => {
        const changed = await write(
          db,
          `UPDATE pagaqr_attempts SET state = 'charge_issued', charge_id = ?
           WHERE attempt_id = ? AND state IN ('pending', 'charge_uncertain')`,
          [input.chargeId, input.attemptId],
        );
        if (changed > 0) await traceAttempt(db, input.attemptId, "charge_issued", null);
      });
    },

    async recordChargeUncertain(input): Promise<void> {
      await inTransaction(pool, async (db) => {
        const changed = await write(
          db,
          "UPDATE pagaqr_attempts SET state = 'charge_uncertain' WHERE attempt_id = ? AND state = 'pending'",
          [input.attemptId],
        );
        if (changed > 0) await traceAttempt(db, input.attemptId, "charge_uncertain", null);
      });
    },

    /** A definite rejection: no charge exists, so the attempt ends and the order may be charged again. */
    async recordChargeFailed(input): Promise<void> {
      await inTransaction(pool, async (db) => {
        const changed = await write(
          db,
          `UPDATE pagaqr_attempts SET state = 'expired' WHERE attempt_id = ? AND state IN ${ACTIVE}`,
          [input.attemptId],
        );
        if (changed > 0) await traceAttempt(db, input.attemptId, "charge_failed", null);
      });
    },

    async findAttempt(query): Promise<ChargeAttempt | undefined> {
      const [where, value] =
        "attemptId" in query
          ? ["attempt_id = ?", query.attemptId]
          : "chargeId" in query
            ? ["charge_id = ?", query.chargeId]
            : ["order_id = ?", query.orderId];
      // The current attempt wins: the active one, then the newest version. Time only breaks what
      // remains, because two attempts can share a millisecond and a store clock can go back.
      const [row] = await select<AttemptRow>(
        pool,
        `SELECT ${attemptColumns("a")} FROM pagaqr_attempts a WHERE a.${where}
         ORDER BY (a.state IN ${ACTIVE} AND NOT a.cancelled) DESC, a.order_version DESC, a.created_at DESC
         LIMIT 1`,
        [value],
      );
      return row ? toAttempt(row) : undefined;
    },

    async listAttemptsToReconcile(input): Promise<readonly ChargeAttempt[]> {
      // Keep one more grace window to retire a pending orphan after the grace elapses.
      const graceStart = toDatetime(new Date(input.now.getTime() - input.graceMs));
      const pendingExpiryFloor = toDatetime(new Date(input.now.getTime() - 2 * input.graceMs));
      const rows = await select<AttemptRow>(
        pool,
        `SELECT ${attemptColumns("a")} FROM pagaqr_attempts a
         WHERE ((NOT a.cancelled
                  AND (a.state IN ('charge_issued', 'charge_uncertain')
                    OR (a.state = 'expired' AND a.expires_at <= ? AND a.expires_at > ?)
                    OR (a.state = 'pending' AND a.created_at <= ? AND a.expires_at > ?)))
                OR (a.cancelled AND a.expires_at > ?))
           AND NOT EXISTS (SELECT 1 FROM pagaqr_incidents i WHERE i.attempt_id = a.attempt_id)
         ORDER BY a.created_at`,
        [
          toDatetime(input.now),
          graceStart,
          input.pendingBefore === undefined ? null : toDatetime(input.pendingBefore),
          pendingExpiryFloor,
          graceStart,
        ],
      );
      return rows.map(toAttempt);
    },

    async confirmedTransactionId(orderId): Promise<string | null> {
      const [row] = await select<{ transaction_id: string }>(
        pool,
        "SELECT transaction_id FROM pagaqr_confirmations WHERE order_id = ?",
        [orderId],
      );
      return row?.transaction_id ?? null;
    },

    /** The notice id is recorded once; a replay changes nothing. */
    applyNotice(input): Promise<ApplyResult> {
      return inTransaction(pool, async (db) => {
        if (!(await consumeNotice(db, input.eventId, input.receivedAt))) return "duplicate";
        return settle(db, input.attemptId, input.decision, input.receivedAt, options.readOrderSnapshot);
      });
    },

    recordNotice(input): Promise<"recorded" | "duplicate"> {
      return inTransaction(pool, async (db) => {
        if (!(await consumeNotice(db, input.eventId, input.receivedAt))) return "duplicate";
        if (input.incident !== undefined) {
          // Money already confirmed is not the store's to refund, even if the notice found no attempt.
          await lock(db, TRANSACTION, input.incident.transactionId);
          const kept = await recordIncident(
            db,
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
      return inTransaction(pool, (db) =>
        settle(
          db,
          input.attemptId,
          input.decision,
          input.decidedAt,
          options.readOrderSnapshot,
          input.recoveredChargeId,
        ),
      );
    },

    async listIncidents(input): Promise<readonly PaymentIncident[]> {
      if (!Number.isSafeInteger(input.limit) || input.limit < 1) {
        return Promise.reject(new TypeError("The incident limit must be a positive whole number"));
      }
      const rows = await select<{
        incident_id: string;
        reason: IncidentReason;
        order_id: string | null;
        attempt_id: string | null;
        transaction_id: string | null;
        recorded_at: string;
      }>(
        pool,
        `SELECT CAST(i.incident_id AS CHAR) AS incident_id, i.reason, a.order_id, i.attempt_id,
                i.transaction_id, ${datetime("i.recorded_at", "recorded_at")}
         FROM pagaqr_incidents i LEFT JOIN pagaqr_attempts a ON a.attempt_id = i.attempt_id
         WHERE NOT EXISTS (SELECT 1 FROM pagaqr_incident_resolutions r WHERE r.incident_id = i.incident_id)
           AND NOT EXISTS (SELECT 1 FROM pagaqr_confirmations c WHERE c.transaction_id = i.transaction_id)
         ORDER BY i.incident_id LIMIT ?`,
        [input.limit],
      );
      return rows.map((row) => ({
        incidentId: row.incident_id,
        reason: row.reason,
        orderId: row.order_id as OrderId | null,
        attemptId: row.attempt_id as AttemptId | null,
        transactionId: row.transaction_id,
        recordedAt: fromDatetime(row.recorded_at),
      }));
    },

    async resolveIncident(input): Promise<void> {
      if (!/^[1-9]\d{0,17}$/.test(input.incidentId)) {
        return Promise.reject(new TypeError("Unknown incident id"));
      }
      await inTransaction(pool, async (db) => {
        const [incident] = await select<{ reason: string; attempt_id: string | null }>(
          db,
          "SELECT reason, attempt_id FROM pagaqr_incidents WHERE incident_id = ?",
          [input.incidentId],
        );
        if (incident === undefined) return;
        try {
          await db.query("INSERT INTO pagaqr_incident_resolutions (incident_id, resolved_at) VALUES (?, ?)", [
            input.incidentId,
            toDatetime(input.now),
          ]);
        } catch (error) {
          // Resolving twice keeps the first resolution.
          if (isDuplicateKey(error)) return;
          throw error;
        }
        if (incident.attempt_id !== null)
          await traceAttempt(db, incident.attempt_id, "incident_resolved", input.now, incident.reason);
      });
    },

    takeFulfillmentOrders(input): Promise<readonly FulfillmentOrder[]> {
      const now = toDatetime(input.now);
      const leaseUntil = toDatetime(new Date(input.now.getTime() + input.leaseMs));
      return inTransaction(pool, async (db) => {
        const taken = await select<{ order_id: string; transaction_id: string; amount: string }>(
          db,
          // Walking the index in order stops at the limit. A sort would read, and lock, every
          // eligible order first, and a concurrent consumer would then skip them all.
          `SELECT order_id, transaction_id, CAST(amount AS CHAR) AS amount
           FROM pagaqr_fulfillments FORCE INDEX (pagaqr_fulfillments_created)
           WHERE acknowledged_at IS NULL AND (lease_until IS NULL OR lease_until <= ?)
           ORDER BY created_at, order_id LIMIT ? FOR UPDATE SKIP LOCKED`,
          [now, input.limit],
        );
        if (taken.length === 0) return [];
        const orderIds = taken.map((row) => row.order_id);
        await db.query(
          "UPDATE pagaqr_fulfillments SET lease_until = ?, taken_at = COALESCE(taken_at, ?) WHERE order_id IN (?)",
          [leaseUntil, now, orderIds],
        );
        const queued = await select<{ attempt_id: string; order_id: string }>(
          db,
          `SELECT a.attempt_id, a.order_id FROM pagaqr_attempts a
           JOIN pagaqr_confirmations c ON c.attempt_id = a.attempt_id
           WHERE a.state = 'paid' AND c.order_id IN (?)`,
          [orderIds],
        );
        if (queued.length > 0) {
          await db.query("UPDATE pagaqr_attempts SET state = 'fulfillment_queued' WHERE attempt_id IN (?)", [
            queued.map((row) => row.attempt_id),
          ]);
          for (const row of queued) await trace(db, row.order_id, "fulfillment_queued", input.now);
        }
        return taken.map((row) => ({
          orderId: row.order_id as OrderId,
          transactionId: row.transaction_id,
          amount: Number(row.amount) as Centavos,
        }));
      });
    },

    async acknowledgeFulfillment(input): Promise<void> {
      await inTransaction(pool, async (db) => {
        const changed = await write(
          db,
          "UPDATE pagaqr_fulfillments SET acknowledged_at = ? WHERE order_id = ? AND acknowledged_at IS NULL",
          [toDatetime(input.now), input.orderId],
        );
        if (changed > 0) await trace(db, input.orderId, "fulfillment_acknowledged", input.now);
      });
    },
  };
}

export type MysqlPersistence = PersistencePort;
