import { editUnpaidOrder } from "@pagaqr/postgres";
import type { ReadPostgresOrderSnapshot } from "@pagaqr/postgres";
import { centavos } from "pagaqr";
import type { OrderId } from "pagaqr";
import type { Pool } from "pg";
import type { OrderRepository } from "./order-repository";
import type { Order, OrderLine } from "./orders";

// The store's own table, apart from the SDK's: the store owns its orders, the SDK only reads their snapshot.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS store_orders (
  order_id text PRIMARY KEY,
  version integer NOT NULL CHECK (version >= 1),
  lines jsonb NOT NULL,
  total_centavos bigint NOT NULL CHECK (total_centavos > 0),
  cancelled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The SHA-256 of the buyer session that created the order; never the session itself.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS buyer_session_hash text;
-- When the store delivered the paid order; written once.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS fulfilled_at timestamptz`;

// One lock space per schema owner, so two instances never create the table at the same time.
const STORE_SCHEMA_LOCK = 4_718_301;

/** Creates the store's tables; safe to run on every startup and from several instances at once. */
export async function migrateStore(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [STORE_SCHEMA_LOCK]);
    await client.query(SCHEMA);
    await client.query("COMMIT");
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}

interface Row {
  order_id: string;
  version: number;
  lines: OrderLine[];
  total_centavos: string;
  cancelled: boolean;
}

const toOrder = (row: Row): Order => ({
  id: row.order_id as OrderId,
  version: row.version,
  lines: row.lines,
  totalCentavos: Number(row.total_centavos),
  cancelled: row.cancelled,
});

/**
 * Checks that the owner already prepared the store's table, for a role that may use it but never change its shape.
 * A database nobody prepared fails here, on startup, instead of on a buyer's first order.
 */
export async function verifyStoreSchema(pool: Pool): Promise<void> {
  await pool.query("SELECT order_id, buyer_session_hash, fulfilled_at FROM store_orders LIMIT 0");
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Whether an owner prepares the schema before the store starts (`PAGAQR_DATABASE_SCHEMA=prepared`), so the store
 * connects with a role that cannot run migrations. Unset, the store migrates on startup as before.
 */
export function schemaPrepared(env: Env): boolean {
  const value = env["PAGAQR_DATABASE_SCHEMA"];
  if (value === undefined || value === "" || value === "migrate") return false;
  if (value === "prepared") return true;
  throw new Error("PAGAQR_DATABASE_SCHEMA must be migrate or prepared");
}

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

/** The order repository on Postgres: a change applies only over the version it was computed from. */
export function createPostgresOrderRepository(
  pool: Pool,
  prepareSchema: (pool: Pool) => Promise<void> = migrateStore,
): OrderRepository {
  let ready: Promise<void> | undefined;
  const migrated = () => {
    ready ??= prepareSchema(pool).catch((cause: unknown) => {
      ready = undefined;
      throw cause;
    });
    return ready;
  };
  return {
    async get(id) {
      await migrated();
      const { rows } = await pool.query<Row>(
        "SELECT order_id, version, lines, total_centavos, cancelled FROM store_orders WHERE order_id = $1",
        [id],
      );
      return rows[0] ? toOrder(rows[0]) : undefined;
    },
    async insert(order, owner) {
      await migrated();
      const result = await pool.query(
        `INSERT INTO store_orders (order_id, version, lines, total_centavos, cancelled, buyer_session_hash)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (order_id) DO NOTHING`,
        [
          order.id,
          order.version,
          JSON.stringify(order.lines),
          order.totalCentavos,
          order.cancelled,
          owner ?? null,
        ],
      );
      return result.rowCount === 1;
    },
    async replace(order, expectedVersion) {
      await migrated();
      return editUnpaidOrder(
        pool,
        order.id,
        async (client) => {
          const result = await client.query(
            `UPDATE store_orders SET version = $2, lines = $3, total_centavos = $4, cancelled = $5
             WHERE order_id = $1 AND version = $6`,
            [
              order.id,
              order.version,
              JSON.stringify(order.lines),
              order.totalCentavos,
              order.cancelled,
              expectedVersion,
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
