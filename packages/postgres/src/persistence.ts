import { randomUUID } from "node:crypto";
import type { Channel, OrderId, OrderSnapshot, PaymentDecision, PaymentState } from "pagaqr";
import type { Pool, PoolClient } from "pg";

export interface StoredAttempt {
  readonly attemptId: string;
  readonly orderId: string;
  readonly orderVersion: number;
  readonly amount: number;
  readonly channel: Channel;
  readonly state: PaymentState;
  readonly chargeId: string | null;
  readonly expiresAt: Date;
  readonly cancelled: boolean;
}

export type ReserveResult =
  | { readonly reserved: true; readonly attempt: StoredAttempt }
  | { readonly reserved: false; readonly reason: "active_attempt" };

export type ApplyNoticeResult =
  "confirmed" | "not_pending" | "already_confirmed" | "duplicate_payment" | "incident" | "duplicate";

interface AttemptRow {
  attempt_id: string;
  order_id: string;
  order_version: number;
  amount: string;
  channel: Channel;
  state: PaymentState;
  charge_id: string | null;
  expires_at: Date;
  cancelled: boolean;
}

const toAttempt = (row: AttemptRow): StoredAttempt => ({
  attemptId: row.attempt_id,
  orderId: row.order_id,
  orderVersion: row.order_version,
  amount: Number(row.amount),
  channel: row.channel,
  state: row.state,
  chargeId: row.charge_id,
  expiresAt: row.expires_at,
  cancelled: row.cancelled,
});

const UNIQUE_VIOLATION = "23505";
const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === UNIQUE_VIOLATION;

async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    client.release();
    return result;
  } catch (error) {
    // A failed ROLLBACK must not hide the original error, and the broken client leaves the pool.
    await client.query("ROLLBACK").catch(() => undefined);
    client.release(error instanceof Error ? error : true);
    throw error;
  }
  client.release();
}

/** The pagaqr persistence on the store's own Postgres pool. Every write is one atomic statement or transaction. */
export function createPostgresPersistence(pool: Pool) {
  return {
    /** Reserves the single attempt in flight for an order; a second one is refused by the unique index. */
    async reserveCharge(input: {
      readonly snapshot: OrderSnapshot;
      readonly channel: Channel;
      readonly expiresAt: Date;
      readonly now: Date;
    }): Promise<ReserveResult> {
      try {
        const result = await pool.query<AttemptRow>(
          `INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at, created_at)
           VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7) RETURNING *`,
          [
            randomUUID(),
            input.snapshot.orderId,
            input.snapshot.version,
            input.snapshot.total,
            input.channel,
            input.expiresAt,
            input.now,
          ],
        );
        const row = result.rows[0];
        if (!row) throw new Error("Attempt was not stored");
        return { reserved: true, attempt: toAttempt(row) };
      } catch (error) {
        if (isUniqueViolation(error)) return { reserved: false, reason: "active_attempt" };
        throw error;
      }
    },

    /** Records the charge pey accepted for a pending attempt. */
    async recordChargeIssued(input: {
      readonly attemptId: string;
      readonly chargeId: string;
    }): Promise<void> {
      await pool.query(
        "UPDATE pagaqr_attempts SET state = 'charge_issued', charge_id = $2 WHERE attempt_id = $1 AND state = 'pending'",
        [input.attemptId, input.chargeId],
      );
    },

    /** Read-only lookup of an attempt by the charge pey assigned to it. */
    async findAttempt(query: { readonly chargeId: string }): Promise<StoredAttempt | undefined> {
      const result = await pool.query<AttemptRow>("SELECT * FROM pagaqr_attempts WHERE charge_id = $1", [
        query.chargeId,
      ]);
      const row = result.rows[0];
      return row ? toAttempt(row) : undefined;
    },

    /** The transaction that already confirmed the order, if any. */
    async confirmedTransactionId(orderId: OrderId): Promise<string | null> {
      const result = await pool.query<{ transaction_id: string }>(
        "SELECT transaction_id FROM pagaqr_confirmations WHERE order_id = $1",
        [orderId],
      );
      return result.rows[0]?.transaction_id ?? null;
    },

    /**
     * Applies a decided notice in one transaction: the event is recorded once, and the confirmation
     * or the incident is written with it. A replayed event changes nothing. A pending decision is
     * never applied here; the reconciler decides it later with the authenticated query.
     */
    async applyNotice(input: {
      readonly eventId: string;
      readonly receivedAt: Date;
      readonly attemptId: string;
      readonly decision: Exclude<PaymentDecision, { kind: "pending" }>;
    }): Promise<ApplyNoticeResult> {
      return inTransaction(pool, async (client) => {
        const event = await client.query(
          "INSERT INTO pagaqr_events (event_id, received_at) VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING",
          [input.eventId, input.receivedAt],
        );
        if (event.rowCount === 0) return "duplicate";
        const { decision } = input;
        if (decision.kind === "incident") {
          await client.query(
            "INSERT INTO pagaqr_incidents (attempt_id, transaction_id, reason, recorded_at) VALUES ($1, $2, $3, $4)",
            [input.attemptId, decision.transactionId ?? null, decision.reason, input.receivedAt],
          );
          return "incident";
        }
        // The savepoint keeps the event while undoing both confirmation writes if the order
        // was already confirmed by another transaction.
        await client.query("SAVEPOINT confirmation");
        const updated = await client.query<{ order_id: string }>(
          `UPDATE pagaqr_attempts SET state = 'paid'
           WHERE attempt_id = $1 AND state IN ('charge_issued', 'charge_uncertain') AND NOT cancelled
           RETURNING order_id`,
          [input.attemptId],
        );
        const orderId = updated.rows[0]?.order_id;
        if (orderId !== undefined) {
          try {
            await client.query(
              `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
               VALUES ($1, $2, $3, $4, $5)`,
              [orderId, input.attemptId, decision.transactionId, decision.amount, input.receivedAt],
            );
            return "confirmed";
          } catch (error) {
            if (!isUniqueViolation(error)) throw error;
          }
        }
        await client.query("ROLLBACK TO SAVEPOINT confirmation");
        // The order could not be confirmed by this transaction. If another transaction already
        // confirmed it, this one is real money paid twice: it is kept as an incident, never lost.
        const confirmed = await client.query<{ transaction_id: string }>(
          `SELECT c.transaction_id FROM pagaqr_confirmations c
           JOIN pagaqr_attempts a ON a.order_id = c.order_id WHERE a.attempt_id = $1`,
          [input.attemptId],
        );
        const already = confirmed.rows[0]?.transaction_id;
        if (already === undefined) return "not_pending";
        if (already === decision.transactionId) return "already_confirmed";
        await client.query(
          "INSERT INTO pagaqr_incidents (attempt_id, transaction_id, reason, recorded_at) VALUES ($1, $2, 'duplicate_payment', $3)",
          [input.attemptId, decision.transactionId, input.receivedAt],
        );
        return "duplicate_payment";
      });
    },
  };
}

export type PostgresPersistence = ReturnType<typeof createPostgresPersistence>;
