import { Pool } from "pg";
import { operationalEntry, writeDemoTelemetry } from "../pagaqr/telemetry";
import { catalog } from "./catalog";
import { databaseProfile } from "./database-profile";
import { assertApplicationDatabase } from "./database-role";
import { createInMemoryOrderRepository, type OrderRepository } from "./order-repository";
import { createOrderService } from "./order-service";
import { createOrderSnapshotPort } from "./order-snapshot";
import { createPostgresOrderRepository } from "./postgres-orders";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Postgres when DATABASE_URL is set; the memory only outside production, where losing the orders on a restart is
 * acceptable. A production store without a database fails on its first request, never silently in memory.
 */
export function chooseOrderRepository(env: Env): OrderRepository {
  const url = env["DATABASE_URL"];
  if (url) {
    const profile = databaseProfile(url, env);
    if (!profile) throw new Error("DATABASE_URL requires verified TLS for the deployed store");
    const pool = new Pool({
      connectionString: url,
      max: 5,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      lock_timeout: 5_000,
    });
    // An idle connection the database closes (a restart, a failover) must not bring the store down.
    pool.on("error", () => writeDemoTelemetry(operationalEntry("orders_database_error", "orders")));
    return createPostgresOrderRepository(
      pool,
      profile?.preparedRoleRequired ? assertApplicationDatabase : undefined,
    );
  }
  if (env["NODE_ENV"] === "production")
    throw new Error("DATABASE_URL is required to keep orders in production");
  return createInMemoryOrderRepository();
}

/** Resolves the repository on first use, so a build or an import never needs the database. */
function lazyRepository(choose: () => OrderRepository): OrderRepository {
  let chosen: OrderRepository | undefined;
  const repository = () => (chosen ??= choose());
  return {
    get: (id) => repository().get(id),
    insert: (order, owner) => repository().insert(order, owner),
    replace: (order, expectedVersion, owner) => repository().replace(order, expectedVersion, owner),
    ownerOf: (id) => repository().ownerOf(id),
    markFulfilled: (id) => repository().markFulfilled(id),
    requestSupport: (id, owner, at) => repository().requestSupport(id, owner, at),
    recordPrivacyNotice: (id, version, availableAt) =>
      repository().recordPrivacyNotice(id, version, availableAt),
    paymentSummary: (id, owner, notice, consentedAt) =>
      repository().paymentSummary?.(id, owner, notice, consentedAt) ?? Promise.resolve(undefined),
  };
}

// The one module that knows where the orders live. Next loads route handlers and pages as separate module graphs,
// so the repository is kept on globalThis to be shared by all of them.
const holder = globalThis as typeof globalThis & { __pagaqrDemoOrders?: OrderRepository };
const repository = (holder.__pagaqrDemoOrders ??= lazyRepository(() => chooseOrderRepository(process.env)));

export const orderService = createOrderService(repository, catalog);
export const orderRepository = repository;
export const orderSnapshots = createOrderSnapshotPort(repository);
