import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { createSafeLogger } from "pagaqr";
import type { ClockPort, OrderId } from "pagaqr";
import type { Payments } from "./compose";
import { methodNotAllowed } from "./handlers";
import { unavailableResponse, type PaymentsLoader } from "./loader";
import { writeDemoTelemetry } from "./telemetry";

const NO_STORE = { "Cache-Control": "private, no-store" };
const BATCH = 50;

/** Compares two secrets in constant time; their SHA-256 digests have the same length whatever they hold. */
export function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * The scheduled job: recovers payments whose notice never arrived and delivers the paid orders. Any scheduler can call
 * it with the Bearer secret; Vercel Cron is one of them.
 */
export function createCronHandler(deps: {
  readonly loader: PaymentsLoader<Payments>;
  /** The secret the scheduler sends as a Bearer token; read on every call, before anything starts. */
  readonly secret: () => string | undefined;
  /** The store's own delivery: durable and idempotent, true only the first time for an order. */
  readonly fulfill: (orderId: OrderId) => Promise<boolean>;
  readonly log?: (line: string) => void;
  readonly clock?: ClockPort;
}) {
  const { log } = deps;
  const logger = createSafeLogger(
    log ? (entry) => log(JSON.stringify(entry)) : writeDemoTelemetry,
    deps.clock,
  );
  return async (request: Request): Promise<Response> => {
    // Only GET runs the job: a HEAD or any other probe never reconciles nor delivers.
    if (request.method !== "GET") return methodNotAllowed("GET")();
    const expected = deps.secret();
    if (!expected) return unavailableResponse(new Error("cron secret missing"));
    const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
    if (!sameSecret(given, expected)) {
      logger.event("cron_unauthorized", {});
      return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
    }
    logger.event("cron_authorized", {});
    let payments: Payments;
    try {
      payments = await deps.loader.get();
    } catch (cause) {
      return unavailableResponse(cause);
    }
    let decisions: Awaited<ReturnType<Payments["sdk"]["reconcile"]>>;
    let fulfilled = 0;
    try {
      decisions = await payments.sdk.reconcile({});
      for (;;) {
        const batch = await payments.sdk.takeOrdersToFulfill(BATCH);
        for (const order of batch) {
          // The effect first, the acknowledgement after: a crash in between redelivers, and the effect does not repeat.
          if (await deps.fulfill(order.orderId)) fulfilled++;
          else logger.event("fulfillment_duplicate", {});
          await payments.sdk.acknowledgeFulfilled(order.orderId);
        }
        if (batch.length < BATCH) break;
      }
    } catch {
      // A failure mid-run is reported by kind only: the error of a dependency may carry data. The leases bring the
      // unacknowledged orders back on the next run.
      logger.event("cron_failed", {});
      return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
    }
    return Response.json(
      {
        confirmed: decisions.filter((d) => d.kind === "confirm").length,
        incidents: decisions.filter((d) => d.kind === "incident").length,
        fulfilled,
      },
      { headers: NO_STORE },
    );
  };
}
