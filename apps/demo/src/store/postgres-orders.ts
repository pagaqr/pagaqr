import { editUnpaidOrder } from "@pagaqr/postgres";
import type { ReadPostgresOrderSnapshot } from "@pagaqr/postgres";
import { centavos } from "pagaqr";
import type { OrderId, OrderSnapshot } from "pagaqr";
import { ORDER_TERMS_VERSION } from "../order-terms";
import type { Pool, PoolClient } from "pg";
import type { OrderRepository } from "./order-repository";
import type { Order, OrderLine } from "./orders";

import { migrateStore } from "./store-schema";

export { migrateStore } from "./store-schema";

interface Row {
  order_id: string;
  version: number;
  lines: OrderLine[];
  total_centavos: string;
  cancelled: boolean;
  acceptance: Order["acceptance"] | null;
}

const toOrder = (row: Row): Order => ({
  id: row.order_id as OrderId,
  version: row.version,
  lines: row.lines,
  totalCentavos: Number(row.total_centavos),
  cancelled: row.cancelled,
  ...(row.acceptance ? { acceptance: row.acceptance } : {}),
});

/** Reads the live order using the SDK transaction that holds its order lock. */
export const readPostgresOrderSnapshot: ReadPostgresOrderSnapshot = async (client, orderId) => {
  const { rows } = await client.query<Pick<Row, "version" | "total_centavos" | "cancelled">>(
    "SELECT version, total_centavos, cancelled FROM store_orders WHERE order_id = $1",
    [orderId],
  );
  const row = rows[0];
  if (!row) return undefined;
  const total = centavos(Number(row.total_centavos));
  if (!total.ok) return undefined;
  return { orderId, version: row.version, total: total.value, cancelled: row.cancelled };
};

/** Checks the offer accepted by the buyer while the SDK holds the order lock. */
export async function hasOrderAcceptance(
  client: Pick<PoolClient, "query">,
  snapshot: OrderSnapshot,
): Promise<boolean> {
  const { rows } = await client.query<Pick<Row, "acceptance">>(
    "SELECT acceptance FROM store_orders WHERE order_id = $1 AND version = $2 AND total_centavos = $3",
    [snapshot.orderId, snapshot.version, snapshot.total],
  );
  const receipt = rows[0]?.acceptance;
  return (
    receipt?.orderVersion === snapshot.version &&
    receipt.totalCentavos === snapshot.total &&
    receipt.termsVersion === ORDER_TERMS_VERSION &&
    typeof receipt.acceptedAt === "string" &&
    Number.isFinite(Date.parse(receipt.acceptedAt))
  );
}

/** The order repository on Postgres: a change applies only over the version it was computed from. */
export function createPostgresOrderRepository(
  pool: Pool,
  prepare: (pool: Pool) => Promise<void> = migrateStore,
): OrderRepository {
  let ready: Promise<void> | undefined;
  const migrated = () => {
    ready ??= prepare(pool).catch((cause: unknown) => {
      ready = undefined;
      throw cause;
    });
    return ready;
  };
  return {
    async get(id) {
      await migrated();
      const { rows } = await pool.query<Row>(
        "SELECT order_id, version, lines, total_centavos, cancelled, acceptance FROM store_orders WHERE order_id = $1",
        [id],
      );
      return rows[0] ? toOrder(rows[0]) : undefined;
    },
    async insert(order, owner) {
      await migrated();
      const result = await pool.query(
        `INSERT INTO store_orders (order_id, version, lines, total_centavos, cancelled, buyer_session_hash, acceptance)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (order_id) DO NOTHING`,
        [
          order.id,
          order.version,
          JSON.stringify(order.lines),
          order.totalCentavos,
          order.cancelled,
          owner ?? null,
          order.acceptance ? JSON.stringify(order.acceptance) : null,
        ],
      );
      return result.rowCount === 1;
    },
    async replace(order, expectedVersion, owner) {
      await migrated();
      return editUnpaidOrder(
        pool,
        order.id,
        async (client) => {
          const result = await client.query(
            `UPDATE store_orders SET version = $2, lines = $3, total_centavos = $4, cancelled = $5
             WHERE order_id = $1 AND version = $6 AND ($7::text IS NULL OR buyer_session_hash = $7)`,
            [
              order.id,
              order.version,
              JSON.stringify(order.lines),
              order.totalCentavos,
              order.cancelled,
              expectedVersion,
              owner ?? null,
            ],
          );
          return result.rowCount === 1;
        },
        order,
      );
    },
    async ownerOf(id) {
      await migrated();
      const { rows } = await pool.query<{ buyer_session_hash: string | null }>(
        "SELECT buyer_session_hash FROM store_orders WHERE order_id = $1",
        [id],
      );
      return rows[0]?.buyer_session_hash ?? undefined;
    },
    async recordPrivacyNotice(id, version, availableAt) {
      await migrated();
      const result = await pool.query(
        `INSERT INTO store_privacy_notices (order_id, notice_version, available_at)
         SELECT order_id, $2, $3 FROM store_orders WHERE order_id = $1
         ON CONFLICT (order_id, notice_version) DO NOTHING`,
        [id, version, availableAt],
      );
      return result.rowCount === 1;
    },
    async requestSupport(id, owner, requestedAt) {
      await migrated();
      const { rows } = await pool.query<{ accepted: boolean }>(
        `WITH allowed AS (
           SELECT order_id FROM store_orders WHERE order_id = $1 AND buyer_session_hash = $2 FOR UPDATE
         ), saved AS (
           INSERT INTO store_order_support (order_id, requested_at)
           SELECT order_id, $3 FROM allowed ON CONFLICT (order_id) DO NOTHING
         )
         SELECT EXISTS (SELECT 1 FROM allowed) AS accepted`,
        [id, owner, requestedAt],
      );
      return rows[0]?.accepted === true;
    },
    async paymentSummary(id, owner, notice, consentedAt) {
      await migrated();
      const { rows } = await pool.query<{ paid_at: Date; amount: string }>(
        `WITH allowed AS (
           SELECT orders.order_id, orders.version
           FROM store_orders AS orders JOIN store_privacy_notices AS notice USING (order_id)
           WHERE orders.order_id = $1 AND orders.buyer_session_hash = $2 AND NOT orders.cancelled
             AND notice.notice_version = $3 AND notice.available_at <= $4 FOR UPDATE OF orders
         ), confirmed AS (
           SELECT allowed.order_id, allowed.version, payment.confirmed_at, payment.amount
           FROM allowed JOIN pagaqr_confirmations AS payment USING (order_id)
         ), consent AS (
           INSERT INTO store_privacy_consents (order_id, order_version, notice_version, purpose, consented_at)
           SELECT order_id, version, $3, 'optional_payment_summary', $4 FROM confirmed
           ON CONFLICT DO NOTHING
         )
         SELECT confirmed_at AS paid_at, amount::text FROM confirmed`,
        [id, owner, notice, consentedAt],
      );
      const payment = rows[0];
      if (!payment) return undefined;
      const total = centavos(Number(payment.amount));
      if (!total.ok) return undefined;
      return { paidAt: payment.paid_at.toISOString(), totalCentavos: total.value };
    },
    async markFulfilled(id) {
      await migrated();
      const result = await pool.query(
        "UPDATE store_orders SET fulfilled_at = now() WHERE order_id = $1 AND fulfilled_at IS NULL",
        [id],
      );
      return result.rowCount === 1;
    },
  };
}
