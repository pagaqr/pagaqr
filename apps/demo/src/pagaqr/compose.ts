import "server-only";
import {
  createPostgresPersistence,
  createPostgresPhoneCounter,
  createPostgresQrStore,
  migrate,
} from "@pagaqr/postgres";
import type { ReadPostgresOrderSnapshot } from "@pagaqr/postgres";
import { createSafeLogger, systemClock, type ClockPort, type OrderSnapshotPort } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import {
  createFetchRoutes,
  createNoticeRoute,
  createNoticeVerifier,
  type AuthorizeOrderAccess,
} from "pagaqr/fetch";
import { createPeyGateway, PEY_PROFILE } from "pagaqr/pey";
import { Pool } from "pg";
import { assertApplicationDatabase } from "../store/database-role";
import { PEY_OFFICIAL_BASE_URL, type PaymentConfig } from "./config";

/** What the store needs from its own side to take payments. */
export interface StoreSide {
  readonly orders: OrderSnapshotPort;
  readonly authorizeOrderAccess: AuthorizeOrderAccess;
  /** Runs the store's own migrations after the SDK's. */
  readonly migrateStore?: (pool: Pool) => Promise<void>;
  readonly readOrderSnapshot?: ReadPostgresOrderSnapshot;
  /** The store's clock; the system's unless a test drives the time. */
  readonly clock?: ClockPort;
}

/** Each diagnostic line goes to stdout as JSON; the safe logger only lets through its listed fields. */
const writeEntry = (entry: unknown) => {
  process.stdout.write(JSON.stringify(entry) + "\n");
};

/** Composes the SDK for this instance: Postgres for every store that must be shared between instances. */
export async function startPayments(config: PaymentConfig, store: StoreSide) {
  const clock = store.clock ?? systemClock;
  // Every wait is bounded, so a stuck database fails the request instead of holding it.
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 5,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    lock_timeout: 5_000,
  });
  // An idle connection the database closes (a restart, a failover) must not bring the store down.
  pool.on("error", () => process.stderr.write(JSON.stringify({ event: "payments_database_error" }) + "\n"));
  try {
    if (config.databaseRoleRequired) await assertApplicationDatabase(pool);
    else {
      await migrate(pool);
      await store.migrateStore?.(pool);
    }
    const logger = createSafeLogger(writeEntry, clock);
    const sdk = await createPagaqr({
      config: {
        environment: config.environment,
        gatewayBaseUrl: config.peyBaseUrl,
        bankAccountId: config.bankAccountId,
        approvedClabe: config.approvedClabe,
        webhookSecrets: config.webhookSecrets,
        pushExpirationSeconds: 600,
        qrExpirationSeconds: 600,
      },
      startup: {
        apiKey: config.peyApiKey,
        profile: {
          ...PEY_PROFILE,
          officialBaseUrl: PEY_OFFICIAL_BASE_URL,
          // Outside production the approved account and notice secrets are the test ones.
          testClabes: config.environment === "test" ? [config.approvedClabe] : [],
          testWebhookSecrets: config.environment === "test" ? config.webhookSecrets : [],
        },
      },
      logger,
      verifyNotice: createNoticeVerifier(config.webhookSecrets),
      gateway: createPeyGateway({
        baseUrl: config.peyBaseUrl,
        apiKey: config.peyApiKey,
        bankAccountId: config.bankAccountId,
        fetch: (input, init) =>
          fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) }),
      }),
      persistence: createPostgresPersistence(
        pool,
        store.readOrderSnapshot ? { readOrderSnapshot: store.readOrderSnapshot } : undefined,
      ),
      orders: store.orders,
      store: { bankAccountId: config.bankAccountId, apiKeyId: config.peyApiKeyId },
      clock,
      phoneKeySecret: config.phoneKeySecret,
    });
    const routes = createFetchRoutes(sdk, {
      storeOrigin: config.storeOrigin,
      authorizeOrderAccess: store.authorizeOrderAccess,
      logger,
      clock,
      qrStore: createPostgresQrStore(pool, clock),
      phoneSessions: createPostgresPhoneCounter(pool, config.phoneKeySecret),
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
