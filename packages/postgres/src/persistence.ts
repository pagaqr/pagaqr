import { randomUUID } from "node:crypto";
import type {
  ApplyResult,
  AuthenticatedNoticeReceipt,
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
  RecentPaymentConfirmation,
  ReserveChargeResult,
  SettlingDecision,
} from "pagaqr";
import type { Pool, PoolClient } from "pg";
import { checkout } from "./client.js";

interface AttemptRow {
  attempt_id: string;
  order_id: string;
  order_version: number;
  amount: string;
  channel: Channel;
  state: PaymentState;
  charge_id: string | null;
  expires_at: Date;
  created_at: Date;
  cancelled: boolean;
}

const toAttempt = (row: AttemptRow): ChargeAttempt => ({
  attemptId: row.attempt_id as AttemptId,
  orderId: row.order_id as OrderId,
  orderVersion: row.order_version,
  amount: Number(row.amount) as Centavos,
  channel: row.channel,
  state: row.state,
  chargeId: row.charge_id,
  expiresAt: row.expires_at,
  createdAt: row.created_at,
  cancelled: row.cancelled,
});

const isWholeLimit = (limit: { readonly max: number; readonly windowMs: number }) =>
  Number.isSafeInteger(limit.max) &&
  limit.max >= 1 &&
  Number.isSafeInteger(limit.windowMs) &&
  limit.windowMs >= 1;

const UNIQUE_VIOLATION = "23505";
const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === UNIQUE_VIOLATION;

// Serializes what reads or writes one order: a reservation and a confirmation of the same order
// never interleave. The two-key form keeps it apart from the migration's single-key session lock.
export const ORDER_LOCK_SPACE = 4_718_202;
// The send limits span orders: one phone, and the whole store, are counted one reservation at a
// time. Always taken after the order's lock and in this order, so no two reservations deadlock.
const PHONE_LOCK_SPACE = 4_718_203;
const STORE_LOCK_SPACE = 4_718_204;
// One transaction's money: confirming it and keeping it aside as an unknown charge never interleave.
const TRANSACTION_LOCK_SPACE = 4_718_206;
function insertNoticeEvent(
  client: PoolClient,
  input: { readonly eventId: string; readonly receivedAt: Date; readonly receiptSha256?: string },
) {
  return client.query(
    "INSERT INTO pagaqr_events (event_id, received_at, receipt_sha256) VALUES ($1, $2, " +
      "(SELECT body_sha256 FROM pagaqr_notice_receipts WHERE event_id = $1 AND body_sha256 = $3)) " +
      "ON CONFLICT (event_id) DO NOTHING",
    [input.eventId, input.receivedAt, input.receiptSha256 ?? null],
  );
}

async function lockTransaction(client: PoolClient, transactionId: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock($1, hashtext($2))", [
    TRANSACTION_LOCK_SPACE,
    transactionId,
  ]);
}
async function lockOrder(client: PoolClient, orderId: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock($1, hashtext($2))", [ORDER_LOCK_SPACE, orderId]);
}
async function lockOrderOf(client: PoolClient, attemptId: AttemptId) {
  const { rows } = await client.query<Pick<AttemptRow, "order_id" | "order_version">>(
    `SELECT order_id, order_version, pg_advisory_xact_lock($1, hashtext(order_id))
     FROM pagaqr_attempts WHERE attempt_id = $2`,
    [ORDER_LOCK_SPACE, attemptId],
  );
  return rows[0];
}

async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const { client, done } = await checkout(pool);
  try {
    // The advisory locks only serialize if each transaction then sees what the previous holder
    // committed. A database whose default isolation is a snapshot would count stale rows after the
    // wait, so the level is fixed here, whatever the server's default.
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const result = await work(client);
    await client.query("COMMIT");
    done();
    return result;
  } catch (error) {
    // A failed ROLLBACK must not hide the original error, and the broken client leaves the pool.
    const rolledBack = await client.query("ROLLBACK").then(
      () => true,
      () => false,
    );
    done(!rolledBack);
    throw error;
  }
}

/** The store queries its order through the connection that holds the SDK's order lock. */
export type ReadPostgresOrderSnapshot = (
  client: Pick<PoolClient, "query">,
  orderId: OrderId,
) => Promise<OrderSnapshot | undefined>;

/**
 * Runs a store edit under the same order lock as reservation and confirmation. A store that
 * passes the replacement version cancels its obsolete attempts as part of the same edit.
 */
export function editUnpaidOrder(
  pool: Pool,
  orderId: OrderId,
  edit: (client: Pick<PoolClient, "query">) => Promise<boolean>,
  replacement?: Pick<OrderSnapshot, "version" | "cancelled">,
): Promise<boolean> {
  return inTransaction(pool, async (client) => {
    await lockOrder(client, orderId);
    // The store can accept edits before its first payment startup has run the SDK migrations.
    const { rows } = await client.query<{ has_payments: boolean; has_timeline: boolean }>(
      `SELECT to_regclass('pagaqr_confirmations') IS NOT NULL AS has_payments,
              to_regclass('pagaqr_order_timeline') IS NOT NULL AS has_timeline`,
    );
    if (rows[0]?.has_payments) {
      const paid = await client.query("SELECT 1 FROM pagaqr_confirmations WHERE order_id = $1", [orderId]);
      if (paid.rowCount) return false;
    }
    const changed = await edit(client);
    if (changed && replacement && rows[0]?.has_timeline) {
      await cancelAttempts(client, orderId, replacement.cancelled ? null : replacement.version, null);
    }
    return changed;
  });
}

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

async function appendConfirmation(client: PoolClient, orderId: string, amount: Centavos, at: Date) {
  await client.query(
    `INSERT INTO pagaqr_order_timeline (order_id, kind, amount, occurred_at)
     VALUES ($1, 'payment_confirmed', $2, $3)`,
    [orderId, amount, at],
  );
}

async function recordIncident(
  client: PoolClient,
  attemptId: AttemptId | null,
  transactionId: string | null,
  reason: IncidentReason,
  at: Date,
  onlyUnconfirmed = false,
): Promise<boolean> {
  const { rows } = await client.query<{ kept: boolean }>(
    `WITH recorded AS (
       INSERT INTO pagaqr_incidents (attempt_id, transaction_id, reason, recorded_at)
       SELECT $1, $2, $3, $4
       WHERE NOT $5 OR NOT EXISTS (SELECT 1 FROM pagaqr_confirmations WHERE transaction_id = $2)
       ON CONFLICT (transaction_id) WHERE transaction_id IS NOT NULL DO NOTHING
       RETURNING attempt_id, reason, recorded_at
     ), traced AS (
       INSERT INTO pagaqr_order_timeline (order_id, kind, reason, occurred_at)
       SELECT a.order_id, 'incident_recorded', r.reason, r.recorded_at
       FROM recorded r JOIN pagaqr_attempts a ON a.attempt_id = r.attempt_id
     )
     SELECT EXISTS (SELECT FROM recorded) AS kept`,
    [attemptId, transactionId, reason, at, onlyUnconfirmed],
  );
  return rows[0]?.kept === true;
}

async function cancelAttempts(client: PoolClient, orderId: OrderId, version: number | null, at: Date | null) {
  await client.query(
    `WITH changed AS (
       UPDATE pagaqr_attempts SET state = 'cancelled', cancelled = true
       WHERE order_id = $1 AND ($2::integer IS NULL OR order_version < $2)
         AND state IN ('pending', 'charge_issued', 'charge_uncertain') AND NOT cancelled
       RETURNING order_id
     )
     INSERT INTO pagaqr_order_timeline (order_id, kind, reason, occurred_at)
     SELECT order_id, 'attempt_cancelled',
       CASE WHEN $2::integer IS NULL THEN 'order_cancelled' ELSE 'order_changed' END,
       COALESCE($3::timestamptz, clock_timestamp())
     FROM changed`,
    [orderId, version, at],
  );
}

/**
 * Confirms the attempt, or records the incident, inside the caller's transaction. A confirmation
 * writes its fulfillment order in the same transaction. If another transaction already confirmed
 * the order, this one is real money paid twice: it is kept as an incident, never lost.
 */
async function settle(
  client: PoolClient,
  attemptId: AttemptId,
  decision: SettlingDecision,
  at: Date,
  readOrderSnapshot?: ReadPostgresOrderSnapshot,
  recoveredChargeId?: string,
): Promise<ApplyResult> {
  if (decision.kind === "incident") {
    // The same money is already an incident: nothing new to record or to announce.
    return (await recordIncident(client, attemptId, decision.transactionId ?? null, decision.reason, at))
      ? "incident"
      : "duplicate";
  }
  // The savepoint undoes both confirmation writes, not the caller's earlier writes, if the order
  // turns out to be confirmed already.
  const attempt = await lockOrderOf(client, attemptId);
  await lockTransaction(client, decision.transactionId);
  if (attempt && readOrderSnapshot) {
    const id = attempt.order_id as OrderId;
    const reason = settlementConflict(
      await readOrderSnapshot(client, id),
      id,
      attempt.order_version,
      decision.amount,
    );
    if (reason) {
      if (!(await recordIncident(client, attemptId, decision.transactionId, reason, at, true)))
        return "duplicate";
      return reason === "late_payment" ? "not_pending" : reason;
    }
  }
  await client.query("SAVEPOINT confirmation");
  let confirmedOrderId: string | undefined;
  try {
    const updated = await client.query<{ order_id: string }>(
      `UPDATE pagaqr_attempts SET state = 'paid', charge_id = COALESCE(charge_id, $2)
       WHERE attempt_id = $1 AND NOT cancelled
         AND (state IN ('charge_issued', 'charge_uncertain') OR (state = 'pending' AND $2::text IS NOT NULL))
         AND ($2::text IS NULL OR charge_id IS NULL OR charge_id = $2)
       RETURNING order_id`,
      [attemptId, recoveredChargeId ?? null],
    );
    const orderId = updated.rows[0]?.order_id;
    if (orderId !== undefined) {
      await client.query(
        `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [orderId, attemptId, decision.transactionId, decision.amount, at],
      );
      await client.query(
        `INSERT INTO pagaqr_fulfillments (order_id, transaction_id, amount, created_at)
         VALUES ($1, $2, $3, $4)`,
        [orderId, decision.transactionId, decision.amount, at],
      );
      confirmedOrderId = orderId;
    }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
  if (confirmedOrderId !== undefined) {
    await appendConfirmation(client, confirmedOrderId, decision.amount, at);
    // A notice that found no attempt kept this money aside. It now belongs to this order.
    await client.query(
      `WITH resolved AS (
         INSERT INTO pagaqr_incident_resolutions (incident_id, resolved_at)
         SELECT incident_id, $2 FROM pagaqr_incidents
         WHERE transaction_id = $1 AND reason = 'unknown_attempt'
         ON CONFLICT (incident_id) DO NOTHING
         RETURNING resolved_at
       )
       INSERT INTO pagaqr_order_timeline (order_id, kind, reason, occurred_at)
       SELECT $3, 'incident_resolved', 'unknown_attempt', resolved_at FROM resolved`,
      [decision.transactionId, at, confirmedOrderId],
    );
    return "confirmed";
  }
  await client.query("ROLLBACK TO SAVEPOINT confirmation");
  if (recoveredChargeId !== undefined) {
    const conflict = await client.query(
      `SELECT 1 FROM pagaqr_attempts
       WHERE (attempt_id = $1 AND charge_id <> $2)
          OR (attempt_id <> $1 AND charge_id = $2)`,
      [attemptId, recoveredChargeId],
    );
    if (conflict.rowCount) {
      // A conflicting association is not evidence about the actual attempt.
      return (await recordIncident(client, null, decision.transactionId, "unknown_attempt", at, true))
        ? "unknown_attempt"
        : "duplicate";
    }
  }
  const confirmed = await client.query<{ transaction_id: string }>(
    `SELECT c.transaction_id FROM pagaqr_confirmations c
     JOIN pagaqr_attempts a ON a.order_id = c.order_id WHERE a.attempt_id = $1`,
    [attemptId],
  );
  const already = confirmed.rows[0]?.transaction_id;
  if (already === undefined) {
    // The attempt expired, failed or was cancelled, and the money arrived anyway: never discarded.
    return (await recordIncident(client, attemptId, decision.transactionId, "late_payment", at))
      ? "not_pending"
      : "duplicate";
  }
  if (already === decision.transactionId) return "already_confirmed";
  return (await recordIncident(client, attemptId, decision.transactionId, "duplicate_payment", at))
    ? "duplicate_payment"
    : "duplicate";
}

/** The pagaqr persistence on the store's own Postgres pool. Every write is one atomic statement or transaction. */
export function createPostgresPersistence(
  pool: Pool,
  options: {
    readonly readOrderSnapshot?: ReadPostgresOrderSnapshot;
    /** A store-specific check performed under the order lock before creating an attempt. */
    readonly authorizeReservation?: (
      client: Pick<PoolClient, "query">,
      snapshot: OrderSnapshot,
    ) => Promise<boolean>;
  } = {},
): PersistencePort {
  return {
    async getOrderTimeline(orderId): Promise<readonly OrderTimelineEntry[]> {
      const { rows } = await pool.query<{
        kind: OrderTimelineEntry["kind"];
        occurred_at: Date;
        channel: Channel | null;
        amount: string | null;
        order_version: number | null;
        reason: OrderTimelineEntry["reason"];
      }>(
        `SELECT kind, occurred_at, channel, amount, order_version, reason
         FROM pagaqr_order_timeline WHERE order_id = $1 ORDER BY entry_id`,
        [orderId],
      );
      return rows.map((row) => ({
        kind: row.kind,
        occurredAt: row.occurred_at,
        channel: row.channel,
        amount: row.amount === null ? null : (Number(row.amount) as Centavos),
        orderVersion: row.order_version,
        reason: row.reason,
      }));
    },

    reserveCharge(input: {
      readonly snapshot: OrderSnapshot;
      readonly channel: Channel;
      readonly phoneKey?: string;
      readonly pushLimit?: { readonly max: number; readonly windowMs: number };
      readonly storeLimit?: { readonly max: number; readonly windowMs: number };
      readonly expiresAt: Date;
      readonly now: Date;
    }): Promise<ReserveChargeResult> {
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
      return inTransaction(pool, async (client): Promise<ReserveChargeResult> => {
        await lockOrder(client, snapshot.orderId);
        const current = options.readOrderSnapshot
          ? await options.readOrderSnapshot(client, snapshot.orderId)
          : snapshot;
        if (!current || current.orderId !== snapshot.orderId)
          return { reserved: false, reason: "order_changed" };
        // A cancelled order, or a newer version of it, cancels the active attempt. These writes
        // commit even when the reservation is refused below.
        if (current.cancelled) {
          await cancelAttempts(client, snapshot.orderId, null, input.now);
          return { reserved: false, reason: "order_cancelled" };
        }
        if (current.version !== snapshot.version || current.total !== snapshot.total)
          return { reserved: false, reason: "order_changed" };
        if (snapshot.cancelled) return { reserved: false, reason: "order_cancelled" };
        const paid = await client.query("SELECT 1 FROM pagaqr_confirmations WHERE order_id = $1", [
          snapshot.orderId,
        ]);
        if (paid.rowCount) return { reserved: false, reason: "order_already_paid" };
        if (options.authorizeReservation && !(await options.authorizeReservation(client, current)))
          return { reserved: false, reason: "order_changed" };
        await cancelAttempts(client, snapshot.orderId, snapshot.version, input.now);
        // An attempt past its expiry no longer blocks: the gateway no longer accepts its payment.
        await client.query(
          `WITH changed AS (
             UPDATE pagaqr_attempts SET state = 'expired'
             WHERE order_id = $1 AND state IN ('pending', 'charge_issued', 'charge_uncertain')
               AND NOT cancelled AND expires_at <= $2
             RETURNING order_id
           )
           INSERT INTO pagaqr_order_timeline (order_id, kind, occurred_at)
           SELECT order_id, 'attempt_expired', $2 FROM changed`,
          [snapshot.orderId, input.now],
        );
        // A refusal from here on undoes only the new attempt.
        await client.query("SAVEPOINT reserve");
        // Each limit counts the attempts reserved in the window that ends now, wherever it falls.
        if (limit !== undefined) {
          await client.query("SELECT pg_advisory_xact_lock($1, hashtext($2))", [
            PHONE_LOCK_SPACE,
            input.phoneKey,
          ]);
          const sent = await client.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM pagaqr_attempts WHERE phone_key = $1 AND created_at > $2",
            [input.phoneKey, new Date(input.now.getTime() - limit.windowMs)],
          );
          if ((sent.rows[0]?.n ?? 0) >= limit.max) {
            await client.query("ROLLBACK TO SAVEPOINT reserve");
            return { reserved: false, reason: "push_limit" };
          }
        }
        if (storeLimit !== undefined) {
          await client.query("SELECT pg_advisory_xact_lock($1, 0)", [STORE_LOCK_SPACE]);
          const charged = await client.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM pagaqr_attempts WHERE created_at > $1",
            [new Date(input.now.getTime() - storeLimit.windowMs)],
          );
          if ((charged.rows[0]?.n ?? 0) >= storeLimit.max) {
            await client.query("ROLLBACK TO SAVEPOINT reserve");
            return { reserved: false, reason: "store_limit" };
          }
        }
        let row: AttemptRow | undefined;
        try {
          const result = await client.query<AttemptRow>(
            `INSERT INTO pagaqr_attempts
               (attempt_id, order_id, order_version, amount, channel, state, phone_key, expires_at, created_at)
             VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8) RETURNING *`,
            [
              randomUUID(),
              snapshot.orderId,
              snapshot.version,
              snapshot.total,
              input.channel,
              input.phoneKey ?? null,
              input.expiresAt,
              input.now,
            ],
          );
          row = result.rows[0];
        } catch (error) {
          if (!isUniqueViolation(error)) throw error;
          await client.query("ROLLBACK TO SAVEPOINT reserve");
          return { reserved: false, reason: "active_attempt" };
        }
        if (!row) throw new Error("Attempt was not stored");
        await client.query(
          `INSERT INTO pagaqr_order_timeline (order_id, kind, channel, amount, order_version, occurred_at)
           VALUES ($1, 'attempt_reserved', $2, $3, $4, $5)`,
          [row.order_id, row.channel, row.amount, row.order_version, row.created_at],
        );
        return { reserved: true, attempt: toAttempt(row) };
      });
    },

    async recordChargeIssued(input: {
      readonly attemptId: AttemptId;
      readonly chargeId: string;
    }): Promise<void> {
      await inTransaction(pool, (client) =>
        client.query(
          `WITH changed AS (
             UPDATE pagaqr_attempts SET state = 'charge_issued', charge_id = $2
             WHERE attempt_id = $1 AND state IN ('pending', 'charge_uncertain') RETURNING order_id
           )
           INSERT INTO pagaqr_order_timeline (order_id, kind) SELECT order_id, 'charge_issued' FROM changed`,
          [input.attemptId, input.chargeId],
        ),
      );
    },

    async recordChargeUncertain(input: { readonly attemptId: AttemptId }): Promise<void> {
      await inTransaction(pool, (client) =>
        client.query(
          `WITH changed AS (
             UPDATE pagaqr_attempts SET state = 'charge_uncertain'
             WHERE attempt_id = $1 AND state = 'pending' RETURNING order_id
           )
           INSERT INTO pagaqr_order_timeline (order_id, kind) SELECT order_id, 'charge_uncertain' FROM changed`,
          [input.attemptId],
        ),
      );
    },

    /** A definite rejection: no charge exists, so the attempt ends and the order may be charged again. */
    async recordChargeFailed(input: { readonly attemptId: AttemptId }): Promise<void> {
      await inTransaction(pool, (client) =>
        client.query(
          `WITH changed AS (
             UPDATE pagaqr_attempts SET state = 'expired'
             WHERE attempt_id = $1 AND state IN ('pending', 'charge_issued', 'charge_uncertain') RETURNING order_id
           )
           INSERT INTO pagaqr_order_timeline (order_id, kind) SELECT order_id, 'charge_failed' FROM changed`,
          [input.attemptId],
        ),
      );
    },

    async findAttempt(
      query:
        { readonly attemptId: AttemptId } | { readonly chargeId: string } | { readonly orderId: OrderId },
    ): Promise<ChargeAttempt | undefined> {
      const [where, value] =
        "attemptId" in query
          ? ["attempt_id = $1", query.attemptId]
          : "chargeId" in query
            ? ["charge_id = $1", query.chargeId]
            : ["order_id = $1", query.orderId];
      const result = await pool.query<AttemptRow>(
        // The current attempt wins: the active one, then the newest version. Time only breaks
        // what remains, because two attempts can share a millisecond and a store clock can go back.
        `SELECT * FROM pagaqr_attempts WHERE ${where}
         ORDER BY (state IN ('pending', 'charge_issued', 'charge_uncertain') AND NOT cancelled) DESC, order_version DESC, created_at DESC
         LIMIT 1`,
        [value],
      );
      const row = result.rows[0];
      return row ? toAttempt(row) : undefined;
    },

    async listAttemptsToReconcile(input: {
      readonly now: Date;
      readonly graceMs: number;
      readonly pendingBefore?: Date;
    }): Promise<readonly ChargeAttempt[]> {
      // Keep one more grace window to retire a pending orphan after the grace elapses.
      const pendingExpiryFloor = new Date(input.now.getTime() - 2 * input.graceMs);
      const result = await pool.query<AttemptRow>(
        `SELECT a.* FROM pagaqr_attempts a
         WHERE (NOT a.cancelled
                  AND (a.state IN ('charge_issued', 'charge_uncertain')
                    OR (a.state = 'expired' AND a.expires_at <= $2 AND a.expires_at > $1)
                    OR (a.state = 'pending' AND a.created_at <= $3 AND a.expires_at > $4))
                OR (a.cancelled AND a.expires_at > $1))
           AND NOT EXISTS (SELECT 1 FROM pagaqr_incidents i WHERE i.attempt_id = a.attempt_id)
         ORDER BY a.created_at`,
        [
          new Date(input.now.getTime() - input.graceMs),
          input.now,
          input.pendingBefore ?? null,
          pendingExpiryFloor,
        ],
      );
      return result.rows.map(toAttempt);
    },

    async confirmedTransactionId(orderId: OrderId): Promise<string | null> {
      const result = await pool.query<{ transaction_id: string }>(
        "SELECT transaction_id FROM pagaqr_confirmations WHERE order_id = $1",
        [orderId],
      );
      return result.rows[0]?.transaction_id ?? null;
    },

    async recordNoticeReceipt(input: AuthenticatedNoticeReceipt): Promise<"conflict" | void> {
      const inserted = await pool.query(
        `INSERT INTO pagaqr_notice_receipts (event_id, received_at, body_sha256, transaction_id, charge_id)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (event_id) DO NOTHING`,
        [input.eventId, input.receivedAt, input.bodySha256, input.transactionId, input.chargeId],
      );
      if (inserted.rowCount === 1) return;
      // The insert waits for competing writers. A new statement sees the committed immutable receipt.
      const original = await pool.query<{ body_sha256: string }>(
        "SELECT body_sha256 FROM pagaqr_notice_receipts WHERE event_id = $1",
        [input.eventId],
      );
      if (original.rows[0]?.body_sha256 !== input.bodySha256) return "conflict";
    },

    async listRecentConfirmations(input): Promise<readonly RecentPaymentConfirmation[]> {
      const { rows } = await pool.query<{
        order_id: OrderId;
        transaction_id: string;
        charge_id: string | null;
        amount: string;
        channel: Channel;
        order_version: number;
        expires_at: Date;
      }>(
        `SELECT c.order_id, c.transaction_id, c.amount, a.charge_id, a.channel, a.order_version, a.expires_at
         FROM pagaqr_confirmations c JOIN pagaqr_attempts a ON a.attempt_id = c.attempt_id
         WHERE c.confirmed_at >= $1 AND ($3::text IS NULL OR c.order_id = $3)
         ORDER BY c.confirmed_at DESC, c.order_id
         LIMIT $2`,
        [input.since, input.limit, input.orderId ?? null],
      );
      return rows.map((row) => ({
        orderId: row.order_id,
        orderVersion: row.order_version,
        expiresAt: row.expires_at,
        transactionId: row.transaction_id,
        chargeId: row.charge_id,
        amount: Number(row.amount) as Centavos,
        channel: row.channel,
      }));
    },

    /** The notice id is recorded once; a replay changes nothing. */
    applyNotice(input: {
      readonly eventId: string;
      readonly receivedAt: Date;
      readonly receiptSha256?: string;
      readonly decidedAt?: Date;
      readonly attemptId: AttemptId;
      readonly decision: SettlingDecision;
    }): Promise<ApplyResult> {
      return inTransaction(pool, async (client) => {
        const event = await insertNoticeEvent(client, input);
        if (event.rowCount === 0) return "duplicate";
        return settle(
          client,
          input.attemptId,
          input.decision,
          input.decidedAt ?? input.receivedAt,
          options.readOrderSnapshot,
        );
      });
    },

    recordNotice(input: {
      readonly eventId: string;
      readonly receivedAt: Date;
      readonly receiptSha256?: string;
      readonly decidedAt?: Date;
      readonly incident?: { readonly reason: IncidentReason; readonly transactionId: string };
    }): Promise<"recorded" | "duplicate"> {
      return inTransaction(pool, async (client) => {
        const event = await insertNoticeEvent(client, input);
        if (event.rowCount === 0) return "duplicate";
        if (input.incident !== undefined) {
          // Money already confirmed is not the store's to refund, even if the notice found no attempt.
          await lockTransaction(client, input.incident.transactionId);
          const kept = await recordIncident(
            client,
            null,
            input.incident.transactionId,
            input.incident.reason,
            input.decidedAt ?? input.receivedAt,
            true,
          );
          if (!kept) return "duplicate";
        }
        return "recorded";
      });
    },

    applyReconciliation(input: {
      readonly attemptId: AttemptId;
      readonly decidedAt: Date;
      readonly decision: SettlingDecision;
      readonly recoveredChargeId?: string;
    }): Promise<ApplyResult> {
      return inTransaction(pool, (client) =>
        settle(
          client,
          input.attemptId,
          input.decision,
          input.decidedAt,
          options.readOrderSnapshot,
          input.recoveredChargeId,
        ),
      );
    },

    async listIncidents(input: { readonly limit: number }): Promise<readonly PaymentIncident[]> {
      if (!Number.isSafeInteger(input.limit) || input.limit < 1) {
        return Promise.reject(new TypeError("The incident limit must be a positive whole number"));
      }
      const result = await pool.query<{
        incident_id: string;
        reason: IncidentReason;
        order_id: string | null;
        attempt_id: string | null;
        transaction_id: string | null;
        recorded_at: Date;
      }>(
        `SELECT i.incident_id::text AS incident_id, i.reason, a.order_id, i.attempt_id, i.transaction_id, i.recorded_at
         FROM pagaqr_incidents i LEFT JOIN pagaqr_attempts a ON a.attempt_id = i.attempt_id
         WHERE NOT EXISTS (SELECT 1 FROM pagaqr_incident_resolutions r WHERE r.incident_id = i.incident_id)
           AND NOT EXISTS (SELECT 1 FROM pagaqr_confirmations c WHERE c.transaction_id = i.transaction_id)
         ORDER BY i.incident_id LIMIT $1`,
        [input.limit],
      );
      return result.rows.map((row) => ({
        incidentId: row.incident_id,
        reason: row.reason,
        orderId: row.order_id as OrderId | null,
        attemptId: row.attempt_id as AttemptId | null,
        transactionId: row.transaction_id,
        recordedAt: row.recorded_at,
      }));
    },

    async resolveIncident(input: { readonly incidentId: string; readonly now: Date }): Promise<void> {
      if (!/^[1-9]\d{0,17}$/.test(input.incidentId)) {
        return Promise.reject(new TypeError("Unknown incident id"));
      }
      // Resolving twice keeps the first resolution.
      await pool.query(
        `WITH resolved AS (
           INSERT INTO pagaqr_incident_resolutions (incident_id, resolved_at)
           SELECT incident_id, $2 FROM pagaqr_incidents WHERE incident_id = $1::bigint
           ON CONFLICT (incident_id) DO NOTHING
           RETURNING incident_id, resolved_at
         )
         INSERT INTO pagaqr_order_timeline (order_id, kind, reason, occurred_at)
         SELECT a.order_id, 'incident_resolved', i.reason, r.resolved_at
         FROM resolved r
         JOIN pagaqr_incidents i ON i.incident_id = r.incident_id
         JOIN pagaqr_attempts a ON a.attempt_id = i.attempt_id`,
        [input.incidentId, input.now],
      );
    },

    takeFulfillmentOrders(input: {
      readonly limit: number;
      readonly leaseMs: number;
      readonly now: Date;
    }): Promise<readonly FulfillmentOrder[]> {
      const leaseUntil = new Date(input.now.getTime() + input.leaseMs);
      return inTransaction(pool, async (client) => {
        const taken = await client.query<{ order_id: string; transaction_id: string; amount: string }>(
          `UPDATE pagaqr_fulfillments SET lease_until = $3, taken_at = COALESCE(taken_at, $2)
           WHERE order_id IN (
             SELECT order_id FROM pagaqr_fulfillments
             WHERE acknowledged_at IS NULL AND (lease_until IS NULL OR lease_until <= $2)
             ORDER BY created_at, order_id LIMIT $1 FOR UPDATE SKIP LOCKED)
           RETURNING order_id, transaction_id, amount`,
          [input.limit, input.now, leaseUntil],
        );
        const orderIds = taken.rows.map((row) => row.order_id);
        await client.query(
          `WITH changed AS (
             UPDATE pagaqr_attempts SET state = 'fulfillment_queued'
             WHERE state = 'paid' AND attempt_id IN (
               SELECT attempt_id FROM pagaqr_confirmations WHERE order_id = ANY($1::text[]))
             RETURNING order_id
           )
           INSERT INTO pagaqr_order_timeline (order_id, kind, occurred_at)
           SELECT order_id, 'fulfillment_queued', $2 FROM changed`,
          [orderIds, input.now],
        );
        return taken.rows.map((row) => ({
          orderId: row.order_id as OrderId,
          transactionId: row.transaction_id,
          amount: Number(row.amount) as Centavos,
        }));
      });
    },

    // A write waits on a row another transaction may change; read committed re-checks it instead of
    // failing, so even a single statement goes through the pinned transaction.
    async acknowledgeFulfillment(input: { readonly orderId: OrderId; readonly now: Date }): Promise<void> {
      await inTransaction(pool, (client) =>
        client.query(
          `WITH changed AS (
             UPDATE pagaqr_fulfillments SET acknowledged_at = $2
             WHERE order_id = $1 AND acknowledged_at IS NULL RETURNING order_id, acknowledged_at
           )
           INSERT INTO pagaqr_order_timeline (order_id, kind, occurred_at)
           SELECT order_id, 'fulfillment_acknowledged', acknowledged_at FROM changed`,
          [input.orderId, input.now],
        ),
      );
    },
  };
}

export type PostgresPersistence = PersistencePort;
