// The store's own orders: a catalog with server prices, and an order table that ties each order to the buyer's session.
import { createHash, randomBytes } from "node:crypto";
import { centavos, type OrderId, type OrderSnapshot } from "pagaqr";
import type { Pool, RowDataPacket } from "mysql2/promise";

/** Prices live on the server: the buyer sends products and quantities, never amounts. */
const CATALOG: Readonly<Record<string, number>> = {
  "taza-barro": 8500,
  "cafe-veracruz": 18000,
};

export interface OrderLine {
  readonly productId: string;
  readonly quantity: number;
}

/** The order table of the store; the owner account creates it next to the SDK's tables. */
export const ORDERS_TABLE = `CREATE TABLE IF NOT EXISTS shop_orders (
  id CHAR(22) NOT NULL PRIMARY KEY,
  session_hash CHAR(64) NOT NULL,
  total_centavos INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  fulfilled_at DATETIME(3) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin`;

/** The total of a well-formed cart in centavos, or undefined for anything the catalog does not sell. */
export function priceCart(input: unknown): number | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const items = (input as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) return undefined;
  let total = 0;
  for (const item of items as unknown[]) {
    const { productId, quantity } = (item ?? {}) as Partial<OrderLine>;
    const price = typeof productId === "string" ? CATALOG[productId] : undefined;
    if (price === undefined || !Number.isInteger(quantity) || quantity! < 1 || quantity! > 10)
      return undefined;
    total += price * quantity!;
  }
  return total;
}

/** The session is kept only as a hash: a leaked table does not open anybody's order. */
const hashSession = (session: string) => createHash("sha256").update(session).digest("hex");

export function createOrders(pool: Pool) {
  return {
    async create(total: number): Promise<{ id: string; session: string }> {
      const id = randomBytes(16).toString("base64url");
      const session = randomBytes(32).toString("base64url");
      await pool.execute("INSERT INTO shop_orders (id, session_hash, total_centavos) VALUES (?, ?, ?)", [
        id,
        hashSession(session),
        total,
      ]);
      return { id, session };
    },
    /** True only when the order exists and belongs to this session. */
    async ownedBy(id: string, session: string | undefined): Promise<boolean> {
      if (!session) return false;
      const [rows] = await pool.execute<RowDataPacket[]>(
        "SELECT 1 FROM shop_orders WHERE id = ? AND session_hash = ?",
        [id, hashSession(session)],
      );
      return rows.length === 1;
    },
    async snapshot(id: OrderId): Promise<OrderSnapshot | undefined> {
      const [rows] = await pool.execute<RowDataPacket[]>(
        "SELECT total_centavos FROM shop_orders WHERE id = ?",
        [id],
      );
      const amount = centavos(Number(rows[0]?.["total_centavos"]));
      if (rows.length !== 1 || !amount.ok) return undefined;
      return { orderId: id, version: 1, total: amount.value, cancelled: false };
    },
    /** The delivery: durable and idempotent, true only the first time. */
    async markFulfilled(id: OrderId): Promise<boolean> {
      const [result] = await pool.execute(
        "UPDATE shop_orders SET fulfilled_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND fulfilled_at IS NULL",
        [id],
      );
      return (result as { affectedRows: number }).affectedRows === 1;
    },
  };
}

export type Orders = ReturnType<typeof createOrders>;
