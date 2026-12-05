import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { createPostgresPersistence, migrate } from "@pagaqr/postgres";
import type { Express } from "express";
import { centavosSinValidar, createSafeLogger, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway, PEY_PROFILE } from "pagaqr/pey";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../../test/setup/postgres.js";

export const ORIGIN = "https://shop.example.test";
export const MOCK_APPROVED_CLABE = "000000000000000000";

export interface Shop {
  readonly db: IsolatedDatabase;
  readonly mock: PeyMock;
  readonly pagaqr: Awaited<ReturnType<typeof createPagaqr>>;
  readonly clock: { now(): Date };
  dispose(): Promise<void>;
}

const order = (id: string): OrderSnapshot => ({
  orderId: id as OrderId,
  version: 1,
  total: centavosSinValidar(15000),
  cancelled: false,
});

/** A store on a fresh test database, with pey replaced by the synthetic simulator. */
export async function openShop(orders: readonly string[]): Promise<Shop> {
  const nowMs = Date.parse("2026-12-02T12:00:00Z");
  const db = await isolatedDatabase();
  let mock: PeyMock | undefined;
  try {
    await migrate(db.pool);
    mock = await startPeyMock({ clock: () => nowMs });
    const clock = { now: () => new Date(nowMs) };
    const snapshots = new Map(orders.map((id) => [id, order(id)]));
    const pagaqr = await createPagaqr({
      startup: {
        apiKey: mock.apiKey,
        profile: {
          ...PEY_PROFILE,
          officialBaseUrl: "https://api.pey.mx",
          testClabes: [MOCK_APPROVED_CLABE],
          testWebhookSecrets: [mock.webhookSecret],
        },
      },
      config: {
        environment: "test",
        gatewayBaseUrl: mock.baseUrl,
        webhookSecrets: [mock.webhookSecret],
        bankAccountId: mock.bankAccountId,
        approvedClabe: MOCK_APPROVED_CLABE,
        qrExpirationSeconds: 600,
        pushExpirationSeconds: 600,
      },
      verifyNotice: createNoticeVerifier([mock.webhookSecret]),
      gateway: createPeyGateway({
        baseUrl: mock.baseUrl,
        apiKey: mock.apiKey,
        bankAccountId: mock.bankAccountId,
      }),
      persistence: createPostgresPersistence(db.pool),
      orders: { getOrderSnapshot: (id) => Promise.resolve(snapshots.get(id)) },
      store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
      clock,
      logger: createSafeLogger(() => undefined),
      phoneKeySecret: "synthetic-phone-hmac-fixture-key-1234567890",
    });
    const opened = mock;
    return {
      db,
      mock: opened,
      pagaqr,
      clock,
      async dispose() {
        try {
          await opened.close();
        } finally {
          await db.dispose();
        }
      },
    };
  } catch (cause) {
    await mock?.close();
    await db.dispose();
    throw cause;
  }
}

export async function confirmations(shop: Shop): Promise<number> {
  const result = await shop.db.pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pagaqr_confirmations",
  );
  return result.rows[0]?.n ?? -1;
}

export interface Server {
  readonly port: number;
  close(): Promise<void>;
}

export async function listen(app: Express): Promise<Server> {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    port: (server.address() as AddressInfo).port,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export interface RawAnswer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
}

/**
 * A request written segment by segment with the plain Node client, so the test controls the bytes
 * on the wire, the Host header and when the body ends. `end: false` leaves the body unfinished.
 */
export function send(
  port: number,
  input: {
    readonly method: string;
    readonly path: string;
    readonly headers?: Record<string, string>;
    readonly segments?: readonly Uint8Array[];
    readonly end?: boolean;
  },
): Promise<RawAnswer> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      { host: "127.0.0.1", port, method: input.method, path: input.path, headers: input.headers ?? {} },
      (incoming) => {
        const chunks: Buffer[] = [];
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
        incoming.on("end", () =>
          resolve({
            status: incoming.statusCode ?? 0,
            headers: incoming.headers,
            body: Buffer.concat(chunks),
          }),
        );
        incoming.on("error", reject);
      },
    );
    // The server may answer and close before an oversized body is fully written.
    outgoing.on("error", (cause: NodeJS.ErrnoException) => {
      if (cause.code !== "EPIPE" && cause.code !== "ECONNRESET") reject(cause);
    });
    void (async () => {
      for (const segment of input.segments ?? []) {
        outgoing.write(segment);
        await new Promise((next) => setTimeout(next, 5));
      }
      if (input.end !== false) outgoing.end();
      else outgoing.flushHeaders();
    })();
  });
}
