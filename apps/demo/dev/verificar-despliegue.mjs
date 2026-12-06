// End-to-end check of a deployed store against its public URL: health, security headers, an order created and the
// guards a stranger can reach. It never charges and needs no secret. One line per check, exit 1 if any fails.
// Usage: `node apps/demo/dev/verificar-despliegue.mjs https://tienda.example [--origen https://canonico] [--evidencia f.json]
// [--api]`. `--api` checks a store without pages (the Express example): the order is read from `/api/store/orders/:id`.
// `--origen` checks a candidate on its own URL (a Cloud Run tag) as the store it will become: the requests carry the
// canonical origin the store was configured with.
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { documentScriptNonces } from "../../../test/setup/document-scripts.ts";
import { buyerCookieName, newBuyerSession } from "../src/store/buyer-session.ts";
import { ORDER_IDEMPOTENCY } from "../src/store/order-id.ts";

/** True when the header carries exactly private and no-store, however the platform spaces them. */
const privateNoStore = (headers) =>
  (headers.get("cache-control") ?? "")
    .split(",")
    .map((directive) => directive.trim().toLowerCase())
    .sort()
    .join(",") === "no-store,private";

export async function verifyDeployment(target, options = {}) {
  const {
    canonical,
    apiOnly,
    fetcher = fetch,
    report,
    signal,
    product = { id: "taza-barro", cents: 8500 },
    diagnosticOrder,
  } = options;
  const origin = new URL(target);
  if (origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password)
    throw new Error("Pass only the origin: scheme, host and port, without a path");
  const STORE = origin.origin;
  const ORIGIN = canonical ? new URL(canonical).origin : STORE;
  const https = origin.protocol === "https:";
  const results = [];
  const check = (name, ok, detail = "") => {
    const result = { name, ok, ...(detail ? { detail } : {}) };
    results.push(result);
    report?.(result);
  };
  const call = (path, init = {}) => {
    const timeout = AbortSignal.timeout(20_000);
    return fetcher(STORE + path, {
      ...init,
      redirect: "manual",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  };

  // Health: the payments composed and their database answered.
  const health = await call("/api/health");
  check(
    "salud → 200 sin caché",
    health.status === 200 && (health.headers.get("cache-control") ?? "").includes("no-store"),
    `HTTP ${String(health.status)}`,
  );

  // Pages: a per-document nonce that signs every script, and the general headers. A store without pages is checked
  // for the same headers on its API.
  if (apiOnly) {
    const res = await call("/api/health");
    check(
      "cabeceras de la API",
      res.headers.get("x-content-type-options") === "nosniff" &&
        res.headers.get("referrer-policy") === "same-origin" &&
        (!https || /max-age=\d{7,}/.test(res.headers.get("strict-transport-security") ?? "")),
      https ? "nosniff, same-origin y HSTS" : "nosniff y same-origin",
    );
  }
  const nonces = [];
  for (const path of apiOnly ? [] : ["/", "/carrito"]) {
    const res = await call(path);
    const policy = res.headers.get("content-security-policy") ?? "";
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    const scripts = documentScriptNonces(await res.text());
    const signed = scripts.filter((value) => value === nonce).length;
    nonces.push(nonce);
    check(
      `CSP de ${path} con nonce en cada <script>`,
      res.status === 200 && Boolean(nonce) && scripts.length > 0 && signed === scripts.length,
      `${String(signed)}/${String(scripts.length)}`,
    );
    check(
      `cabeceras de ${path}`,
      res.headers.get("x-content-type-options") === "nosniff" &&
        res.headers.get("referrer-policy") === "same-origin" &&
        (!https || /max-age=\d{7,}/.test(res.headers.get("strict-transport-security") ?? "")),
      https ? "nosniff, same-origin y HSTS" : "nosniff y same-origin",
    );
  }
  if (!apiOnly) check("nonce distinto por documento", Boolean(nonces[0]) && nonces[0] !== nonces[1]);

  // An order, created from the store's own origin, belongs to its session.
  let order = diagnosticOrder?.read();
  let createdStatus = 201;
  if (!order) {
    if (
      diagnosticOrder &&
      (health.status !== 200 || health.headers.get(ORDER_IDEMPOTENCY.header) !== ORDER_IDEMPOTENCY.version)
    ) {
      check("la tienda anuncia creación idempotente de pedidos", false);
      return { store: STORE, origin: ORIGIN, verifiedAt: new Date().toISOString(), passed: false, results };
    }
    const attempt = diagnosticOrder?.attempt(() => ({
      key: randomBytes(32).toString("base64url"),
      cookie: buyerCookieName(https) + "=" + newBuyerSession(),
    }));
    const created = await call("/api/store/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Origin: ORIGIN,
        ...(attempt && { Cookie: attempt.cookie, "Idempotency-Key": attempt.key }),
      },
      body: JSON.stringify({
        items: [{ productId: product.id, quantity: 1 }],
        acceptedOffer: { termsVersion: "2026-12-04", totalCentavos: product.cents },
      }),
    });
    createdStatus = created.status;
    if (createdStatus === 201) {
      const receipt = await created.json();
      const setCookie = created.headers.get("set-cookie") ?? "";
      const cookie = setCookie.split(";")[0];
      order = {
        id: receipt?.id,
        cookie,
        cookieVerified:
          (!attempt || cookie === attempt.cookie) &&
          /(?:^|;\s*)HttpOnly(?:;|$)/i.test(setCookie) &&
          /(?:^|;\s*)SameSite=Lax(?:;|$)/i.test(setCookie) &&
          (!https || /(?:^|;\s*)Secure(?:;|$)/i.test(setCookie)),
      };
      if (typeof order.id === "string" && order.id && cookie) diagnosticOrder?.save(order);
    }
  }
  order ??= { id: "", cookie: "", cookieVerified: false };
  const { cookie } = order;
  check(
    "crear pedido → 201 con cookie HttpOnly y SameSite=Lax",
    createdStatus === 201 && Boolean(order.id && cookie && order.cookieVerified),
    `HTTP ${String(createdStatus)}`,
  );
  const foreign = await call("/api/store/orders", {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ items: [{ productId: product.id, quantity: 1 }] }),
  });
  check("crear pedido desde otro origen → 403", foreign.status === 403, `HTTP ${String(foreign.status)}`);

  const orderPath = apiOnly ? "/api/store/orders/" : "/pedido/";
  const own = await call(orderPath + String(order.id), { headers: { cookie } });
  const ownBody = await own.text();
  check(
    apiOnly ? "el pedido abre con su sesión" : "la página del pedido abre con su sesión y monta el checkout",
    own.status === 200 &&
      (apiOnly ? JSON.parse(ownBody).id === order.id : ownBody.includes('class="pagaqr-checkout"')),
    `HTTP ${String(own.status)}`,
  );
  const stranger = await call(orderPath + String(order.id));
  const missing = await call(orderPath + "AAAAAAAAAAAAAAAAAAAAAA");
  check(
    "pedido ajeno y pedido inexistente: el mismo 404",
    stranger.status === 404 && missing.status === 404,
    `${String(stranger.status)}/${String(missing.status)}`,
  );
  const statusPath = `/api/pagaqr/orders/${String(order.id)}/status`;
  const strangerStatus = await call(statusPath);
  const missingStatus = await call("/api/pagaqr/orders/AAAAAAAAAAAAAAAAAAAAAA/status");
  check(
    "estado ajeno e inexistente: mismo 404, mismo cuerpo y no-store",
    strangerStatus.status === 404 &&
      (await strangerStatus.text()) === (await missingStatus.text()) &&
      privateNoStore(strangerStatus.headers),
  );
  const pending = await call(statusPath, { headers: { cookie } });
  check(
    "estado del pedido nuevo → pending",
    pending.status === 200 && JSON.stringify(await pending.json()) === '{"state":"pending"}',
  );
  const preview = await call("/vista-de-pago");
  check(
    "la vista de pago de desarrollo no existe → 404",
    preview.status === 404,
    `HTTP ${String(preview.status)}`,
  );

  // The guards that protect the money, reached from outside without any secret.
  const forged = await call("/api/pagaqr/webhooks/pey", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": "msg_verificacion",
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
      "webhook-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    },
    body: JSON.stringify({ type: "transaction.paid", data: { id: "falso" } }),
  });
  check("aviso con firma falsa → 401", forged.status === 401, `HTTP ${String(forged.status)}`);
  const cron = await call("/api/pagaqr/cron");
  check("cron sin secreto → 401, sin ejecutar", cron.status === 401, `HTTP ${String(cron.status)}`);
  const put = await call("/api/pagaqr/charge", { method: "PUT" });
  check(
    "PUT al cobro → 405 con Allow y no-store",
    put.status === 405 && put.headers.get("allow") === "POST" && privateNoStore(put.headers),
  );
  const server = await call("/_next/server/app/page.js");
  check(
    "los archivos del servidor no se publican → 404",
    server.status === 404,
    `HTTP ${String(server.status)}`,
  );

  return {
    store: STORE,
    origin: ORIGIN,
    verifiedAt: new Date().toISOString(),
    passed: results.every((result) => result.ok),
    results,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const evidencePath = option("--evidencia");
  const canonical = option("--origen");
  const apiOnly = args.includes("--api");
  const VALUED = new Set(["--evidencia", "--origen"]);
  const target = args.find((arg, index) => !arg.startsWith("--") && !VALUED.has(args[index - 1] ?? ""));
  if (!target) throw new Error("Pass the store's public origin, for example https://tienda.example");
  const evidence = await verifyDeployment(target, {
    canonical,
    apiOnly,
    report: ({ name, ok, detail }) => {
      process.stdout.write((ok ? "OK  " : "FAIL") + " " + name + (detail ? " · " + detail : "") + "\n");
    },
  });
  const passed = evidence.results.filter((result) => result.ok).length;
  process.stdout.write(
    "\n" + String(passed) + " de " + String(evidence.results.length) + " comprobaciones en verde\n",
  );
  if (evidencePath) writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + "\n");
  process.exitCode = evidence.passed ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main().catch(() => {
    process.stderr.write("No se pudo completar la verificación del despliegue.\n");
    process.exitCode = 1;
  });
}
