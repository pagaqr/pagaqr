import "server-only";
import {
  createPostgresPersistence,
  createPostgresPhoneCounter,
  createPostgresQrStore,
  migrate,
} from "@pagaqr/postgres";
import type { ReadPostgresOrderSnapshot } from "@pagaqr/postgres";
import {
  createSafeLogger,
  systemClock,
  type ClockPort,
  type OrderSnapshot,
  type OrderSnapshotPort,
} from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import {
  createFetchRoutes,
  createNoticeRoute,
  createNoticeVerifier,
  type AuthorizeOrderAccess,
} from "pagaqr/fetch";
import { createPeyGateway, PEY_PROFILE } from "pagaqr/pey";
import { Pool, type PoolClient } from "pg";
import { hasOrderAcceptance } from "../store/postgres-orders";
import { assertApplicationDatabase, STORE_POOL_LIMITS } from "../store/database-role";
import type { PaymentConfig } from "./config";
import { createPhoneConsent } from "./phone-consent";
import { operationalEntry, writeDemoTelemetry } from "./telemetry";

/** What the store needs from its own side to take payments. */
export interface StoreSide {
  readonly orders: OrderSnapshotPort;
  readonly authorizeOrderAccess: AuthorizeOrderAccess;
  /** Runs the store's own migrations after the SDK's. */
  readonly migrateStore?: (pool: Pool) => Promise<void>;
  readonly readOrderSnapshot?: ReadPostgresOrderSnapshot;
  /** The store's clock; the system's unless a test drives the time. */
  readonly clock?: ClockPort;
  readonly requireConsent?: boolean;
  /** A store-owned check after acceptance, under the reservation lock. False holds this version. */
  readonly authorizePaymentRisk?: (
    client: Pick<PoolClient, "query">,
    order: OrderSnapshot,
    at: Date,
  ) => Promise<boolean>;
}

/**
 * The public demo is the store, so the perimeter is its own: the edge firewall allows each IP 20 order and
 * charge requests per 10 minutes, about 60 charges an hour. The store-wide cap is the backstop, sized so that
 * using it up takes some fifty addresses rather than ten, and a handful of them cannot leave every other buyer
 * without a charge.
 */
const DEMO_LIMITS = { store: { max: 3000, windowMs: 60 * 60_000 } } as const;

/** Composes the SDK for this instance: Postgres for every store that must be shared between instances. */
export async function startPayments(config: PaymentConfig, store: StoreSide) {
  const clock = store.clock ?? systemClock;
  const authorizePaymentRisk = store.authorizePaymentRisk;
  // Every wait is bounded, so a stuck database fails the request instead of holding it.
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 5,
    ...STORE_POOL_LIMITS,
    // The order pool takes the same limits. query_timeout bounds a connection that stops answering,
    // which the server-side statement_timeout cannot.
  });
  // An idle connection the database closes (a restart, a failover) must not bring the store down.
  pool.on("error", () =>
    writeDemoTelemetry(operationalEntry("payments_database_error", "payments", {}, clock)),
  );
  try {
    if (config.databaseRoleRequired) await assertApplicationDatabase(pool);
    else {
      await migrate(pool);
      await store.migrateStore?.(pool);
    }
    const logger = createSafeLogger(writeDemoTelemetry, clock);
    const sdk = await createPagaqr({
      config: {
        environment: config.environment,
        gatewayBaseUrl: config.peyBaseUrl,
        bankAccountId: config.bankAccountId,
        clabe: config.approvedClabe,
        approvedClabe: config.approvedClabe,
        webhookSecrets: config.webhookSecrets,
        pushExpirationSeconds: 600,
        qrExpirationSeconds: 600,
      },
      startup: {
        apiKey: config.peyApiKey,
        profile: PEY_PROFILE,
      },
      logger,
      verifyNotice: createNoticeVerifier(config.webhookSecrets),
      gateway: createPeyGateway({
        baseUrl: config.peyBaseUrl,
        apiKey: config.peyApiKey,
        bankAccountId: config.bankAccountId,
      }),
      persistence: createPostgresPersistence(pool, {
        ...(store.readOrderSnapshot ? { readOrderSnapshot: store.readOrderSnapshot } : {}),
        async authorizeReservation(client, snapshot) {
          const accepted = await hasOrderAcceptance(client, snapshot);
          if (!accepted) {
            writeDemoTelemetry(operationalEntry("order_acceptance_required", "payments", {}, clock));
            return false;
          }
          return authorizePaymentRisk?.(client, snapshot, clock.now()) ?? true;
        },
      }),
      orders: store.orders,
      store: { bankAccountId: config.bankAccountId, apiKeyId: config.peyApiKeyId },
      clock,
      phoneKeySecret: config.phoneKeySecret,
      limits: DEMO_LIMITS,
    });
    const routes = createFetchRoutes(sdk, {
      storeOrigin: config.storeOrigin,
      authorizeOrderAccess: store.authorizeOrderAccess,
      logger,
      clock,
      qrStore: createPostgresQrStore(pool, clock),
      phoneSessions: createPostgresPhoneCounter(pool, config.phoneKeySecret),
      ...(store.requireConsent ? { authorizePhoneUse: createPhoneConsent(pool) } : {}),
    });
    return {
      sdk,
      logger,
      ...routes,
      authorizeOrderAccess: store.authorizeOrderAccess,
      notice: createNoticeRoute(sdk, { clock, logger }),
      pool,
      merchantName: config.merchantName,
      cronSecret: config.cronSecret,
    };
  } catch (cause) {
    await pool.end().catch(() => undefined);
    throw cause;
  }
}

export type Payments = Awaited<ReturnType<typeof startPayments>>;
