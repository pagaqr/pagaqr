// A minimal Express store that takes CoDi payments with pagaqr on MySQL. The payment routes are the SDK's own Fetch
// routes mounted with @pagaqr/express, before any body parser, so the webhook receives the exact bytes pey signed.
import { createHash, timingSafeEqual } from "node:crypto";
import { createExpressHandler } from "@pagaqr/express";
import express from "express";
import { createSafeLogger, systemClock, type OrderId } from "pagaqr";
import { createPagaqr, PagaqrStartupError } from "pagaqr/app";
import { createFetchRoutes, createNoticeRoute, createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway, PEY_PROFILE } from "pagaqr/pey";
import { readConfig } from "./config.ts";
import { openEngine, type Engine } from "./engines/engine.ts";
import { priceCart, type Orders } from "./orders.ts";

const config = readConfig(process.env);
const secure = config.storeOrigin.startsWith("https:");
const NO_STORE = "private, no-store";
const SESSION = "tienda_sesion";
const logger = createSafeLogger((entry) => process.stdout.write(JSON.stringify(entry) + "\n"));

// The engine opens once; until it does, the routes that need it answer 503.
const engine: Promise<Engine> = openEngine(process.env);
engine.catch(() => process.stderr.write("database_unavailable\n"));
const orders: Orders = {
  create: async (total) => (await engine).orders.create(total),
  ownedBy: async (id, session) => (await engine).orders.ownedBy(id, session),
  snapshot: async (id) => (await engine).orders.snapshot(id),
  markFulfilled: async (id) => (await engine).orders.markFulfilled(id),
};

const cookieOf = (header: string | null | undefined) =>
  /(?:^|;\s*)tienda_sesion=([A-Za-z0-9_-]{43})(?:;|$)/.exec(header ?? "")?.[1];

/** Composes the SDK once; a failed start is retried by the next request instead of taking the process down. */
let started: ReturnType<typeof start> | undefined;
async function start() {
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
    startup: { apiKey: config.peyApiKey, profile: PEY_PROFILE },
    logger,
    verifyNotice: createNoticeVerifier(config.webhookSecrets),
    gateway: createPeyGateway({
      baseUrl: config.peyBaseUrl,
      apiKey: config.peyApiKey,
      bankAccountId: config.bankAccountId,
    }),
    persistence: (await engine).persistence,
    orders: { getOrderSnapshot: (id) => orders.snapshot(id) },
    store: { bankAccountId: config.bankAccountId, apiKeyId: config.peyApiKeyId },
    clock: systemClock,
    phoneKeySecret: config.phoneKeySecret,
  });
  const routes = createFetchRoutes(sdk, {
    storeOrigin: config.storeOrigin,
    logger,
    authorizeOrderAccess: async (request, orderId) => {
      const session = cookieOf(request.headers.get("cookie"));
      return (await orders.ownedBy(orderId, session)) ? { sessionId: session! } : false;
    },
  });
  return { sdk, routes, notice: createNoticeRoute(sdk) };
}
function payments() {
  started ??= start().catch((cause: unknown) => {
    started = undefined;
    // Only the SDK's typed startup error names its violations; anything else may carry data and is logged by kind.
    const codes = cause instanceof PagaqrStartupError ? cause.codes : ["startup_failed"];
    process.stderr.write(`payments_unavailable ${codes.join(",")}\n`);
    throw cause;
  });
  return started;
}

const unavailable = (res: express.Response) =>
  res.status(503).set("Cache-Control", NO_STORE).json({ error: "unavailable" });

/** Mounts a payment route; while payments cannot start it answers 503 and logs only the kind. */
function paymentRoute(
  pick: (p: Awaited<ReturnType<typeof start>>, req: express.Request) => (r: Request) => Promise<Response>,
) {
  const options = { storeOrigin: config.storeOrigin };
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    let p: Awaited<ReturnType<typeof start>>;
    try {
      p = await payments();
    } catch {
      unavailable(res);
      return;
    }
    createExpressHandler((request: Request) => pick(p, req)(request), options)(req, res, next);
  };
}

const sameSecret = (given: string, expected: string) => {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
};

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", false);
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    ...(secure ? { "Strict-Transport-Security": "max-age=63072000; includeSubDomains" } : {}),
  });
  next();
});

// The payment routes, before any body parser. `app.all` lets the Fetch route answer 405 with its Allow header.
app.all(
  "/api/pagaqr/charge",
  paymentRoute((p) => p.routes.charge),
);
app.all(
  "/api/pagaqr/orders/:id/status",
  paymentRoute((p, req) => (r) => p.routes.status(r, String(req.params["id"]))),
);
app.all(
  "/api/pagaqr/orders/:id/qr",
  paymentRoute((p, req) => (r) => p.routes.qr(r, String(req.params["id"]))),
);
app.all(
  "/api/pagaqr/webhooks/pey",
  paymentRoute((p) => (r) => p.notice(r)),
);

// The scheduled job: recovers payments whose notice never arrived and delivers the paid orders.
app.all("/api/pagaqr/cron", async (req, res) => {
  res.set("Cache-Control", NO_STORE);
  if (req.method !== "GET")
    return void res.status(405).set("Allow", "GET").json({ error: "method_not_allowed" });
  const given = /^Bearer (.+)$/.exec(req.get("authorization") ?? "")?.[1] ?? "";
  if (!sameSecret(given, config.cronSecret)) return void res.status(401).json({ error: "unauthorized" });
  try {
    const { sdk } = await payments();
    const decisions = await sdk.reconcile({});
    let fulfilled = 0;
    for (;;) {
      const batch = await sdk.takeOrdersToFulfill(50);
      for (const order of batch) {
        if (await orders.markFulfilled(order.orderId)) fulfilled++;
        await sdk.acknowledgeFulfilled(order.orderId);
      }
      if (batch.length < 50) break;
    }
    res.json({ confirmed: decisions.filter((d) => d.kind === "confirm").length, fulfilled });
  } catch {
    logger.event("cron_failed", {});
    unavailable(res);
  }
});

app.get("/api/health", async (_req, res) => {
  try {
    await payments();
    await (await engine).ping();
    res.set("Cache-Control", NO_STORE).json({ status: "ok" });
  } catch {
    unavailable(res);
  }
});

// The store's own routes, with a small JSON parser.
app.post("/api/store/orders", express.json({ limit: "8kb" }), async (req, res) => {
  res.set("Cache-Control", NO_STORE);
  if (req.get("origin") !== config.storeOrigin)
    return void res.status(403).json({ error: "forbidden_origin" });
  const total = priceCart(req.body);
  if (total === undefined) return void res.status(400).json({ error: "invalid_cart" });
  try {
    const { id, session } = await orders.create(total);
    res.cookie(SESSION, session, { httpOnly: true, sameSite: "lax", secure, path: "/" });
    res.status(201).json({ id, totalCentavos: total });
  } catch {
    unavailable(res);
  }
});

// The order as its buyer sees it; another session's order and a missing one get the same 404.
app.get("/api/store/orders/:id", async (req, res) => {
  res.set("Cache-Control", NO_STORE);
  const id = String(req.params["id"]);
  try {
    const owned = await orders.ownedBy(id, cookieOf(req.get("cookie")));
    const snapshot = owned ? await orders.snapshot(id as OrderId) : undefined;
    if (!snapshot) return void res.status(404).json({ error: "not_found" });
    res.json({ id, totalCentavos: Number(snapshot.total) });
  } catch {
    unavailable(res);
  }
});

app.use((_req, res) => void res.status(404).set("Cache-Control", NO_STORE).json({ error: "not_found" }));

app.listen(config.port, () => logger.event("store_listening", {}));
