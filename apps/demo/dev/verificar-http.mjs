// HTTP check of the production build: `next start` with the pey simulator and its own database. It prints one line per
// check and exits 1 if any fails. Usage, after `pnpm -C apps/demo build`: `node dev/verificar-http.mjs`.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { request as httpRequest } from "node:http";
import { startPeyMock } from "@pagaqr/check/pey-mock";
import pg from "pg";
import { documentScriptNonces } from "../../../test/setup/document-scripts.ts";

const PORT = 3100;
const STORE = `http://127.0.0.1:${PORT}`;
const ADMIN_URL =
  process.env["PAGAQR_DEV_ADMIN_URL"] ?? "postgres://pagaqr:pagaqr-test@127.0.0.1:55432/pagaqr_test";
const DATABASE = `pagaqr_http_${Date.now()}`;
const CRON = "http-check-cron-secret-0123456789abcdef";
const results = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) => realFetch(input, { signal: AbortSignal.timeout(20_000), ...init });
const MERCHANT_NAME = "Origen Café S.A. de C.V. (verificación)";
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  process.stdout.write(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` · ${detail}` : ""}\n`);
};

async function admin(sql) {
  const client = new pg.Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** A raw request, for methods fetch refuses (TRACE). */
const raw = (method, path) =>
  new Promise((resolve, reject) => {
    const req = httpRequest(`${STORE}${path}`, { method }, (res) => {
      res.resume();
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });

async function main() {
  await admin(`CREATE DATABASE ${DATABASE}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${DATABASE}`;
  const pey = await startPeyMock({
    port: 3101,
    webhookUrl: `${STORE}/api/pagaqr/webhooks/pey`,
    allowWebhookReceiver: (target) => target.origin === STORE,
  });
  // Next's own binary on this same node, without a shell: killing it then stops the server itself.
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const store = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(PORT)], {
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      DATABASE_URL: url.href,
      PAGAQR_ENVIRONMENT: "test",
      PEY_BASE_URL: pey.baseUrl,
      PEY_API_KEY: pey.apiKey,
      PEY_API_KEY_ID: pey.apiKeyId,
      PEY_BANK_ACCOUNT_ID: pey.bankAccountId,
      PEY_APPROVED_CLABE: "000000000000000000",
      PEY_WEBHOOK_SECRETS: pey.webhookSecret,
      PAGAQR_PHONE_KEY_SECRET: "http-check-phone-key-secret-0123456789",
      PAGAQR_STORE_ORIGIN: STORE,
      PAGAQR_MERCHANT_NAME: MERCHANT_NAME,
      CRON_SECRET: CRON,
    },
  });
  try {
    for (let i = 0; ; i++) {
      try {
        if ((await fetch(STORE)).ok) break;
      } catch {
        /* not up yet */
      }
      if (i > 120) throw new Error("next start never answered");
      await new Promise((r) => setTimeout(r, 500));
    }

    // CSP with a per-document nonce that also signs every script of that document.
    const nonces = [];
    for (const path of ["/", "/carrito"]) {
      const res = await fetch(STORE + path);
      const policy = res.headers.get("content-security-policy") ?? "";
      const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
      const html = await res.text();
      const scripts = documentScriptNonces(html);
      const signed = scripts.filter((value) => value === nonce).length;
      nonces.push(nonce);
      check(
        `CSP de ${path} con nonce en cada <script>`,
        Boolean(nonce) && scripts.length > 0 && signed === scripts.length,
        `${signed}/${scripts.length}`,
      );
      check(
        `cabeceras de ${path}`,
        res.headers.get("x-content-type-options") === "nosniff" &&
          res.headers.get("referrer-policy") === "same-origin",
      );
    }
    check("nonce distinto por documento", nonces[0] !== nonces[1]);
    const prefetch = await fetch(STORE + "/carrito", {
      headers: { "next-router-prefetch": "1", purpose: "prefetch" },
    });
    check("precarga con cabeceras generales", prefetch.headers.get("x-content-type-options") === "nosniff");

    // An order belongs to its session.
    const created = await fetch(STORE + "/api/store/orders", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: STORE },
      body: JSON.stringify({
        items: [{ productId: "taza-barro", quantity: 1 }],
        acceptedOffer: { termsVersion: "2026-12-04", totalCentavos: 8500 },
      }),
    });
    const setCookie = created.headers.get("set-cookie") ?? "";
    const cookie = setCookie.split(";")[0];
    const order = await created.json();
    check(
      "crear pedido emite la cookie HttpOnly y SameSite=Lax",
      created.status === 201 && /HttpOnly/.test(setCookie) && /SameSite=Lax/.test(setCookie),
    );
    const foreignOrigin = await fetch(STORE + "/api/store/orders", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: "http://evil.example" },
      body: JSON.stringify({ items: [{ productId: "taza-barro", quantity: 1 }] }),
    });
    check("crear pedido desde otro origen → 403", foreignOrigin.status === 403);
    const own = await fetch(`${STORE}/pedido/${order.id}`, { headers: { cookie } });
    const stranger = await fetch(`${STORE}/pedido/${order.id}`);
    const missing = await fetch(`${STORE}/pedido/AAAAAAAAAAAAAAAAAAAAAA`);
    check("la página del pedido abre con su sesión", own.status === 200);
    const ownHtml = await own.text();
    check(
      "la página del pedido monta el checkout con la razón social del entorno",
      ownHtml.includes('class="pagaqr-checkout"') && ownHtml.includes(MERCHANT_NAME),
    );
    const preview = await fetch(`${STORE}/vista-de-pago`);
    check(
      "la vista de pago de desarrollo no existe en producción → 404",
      preview.status === 404,
      `HTTP ${preview.status}`,
    );
    check(
      "pedido ajeno y pedido inexistente: el mismo 404",
      stranger.status === 404 && missing.status === 404,
      `${stranger.status}/${missing.status}`,
    );
    const statusPath = `/api/pagaqr/orders/${order.id}/status`;
    const strangerStatus = await fetch(STORE + statusPath);
    const missingStatus = await fetch(`${STORE}/api/pagaqr/orders/AAAAAAAAAAAAAAAAAAAAAA/status`);
    check(
      "estado ajeno e inexistente: mismo 404, mismo cuerpo y no-store",
      strangerStatus.status === 404 &&
        (await strangerStatus.text()) === (await missingStatus.text()) &&
        strangerStatus.headers.get("cache-control") === "private, no-store",
    );
    const pending = await fetch(STORE + statusPath, { headers: { cookie } });
    check(
      "estado de un pedido sin cobro → pending",
      pending.status === 200 && JSON.stringify(await pending.json()) === '{"state":"pending"}',
    );
    check(
      "las rutas de la API no llevan la CSP de página",
      !pending.headers.get("content-security-policy") &&
        pending.headers.get("x-content-type-options") === "nosniff",
    );

    // Methods as mounted by Next.
    const put = await fetch(STORE + "/api/pagaqr/charge", { method: "PUT" });
    check(
      "PUT al cobro → 405 con Allow y no-store",
      put.status === 405 &&
        put.headers.get("allow") === "POST" &&
        put.headers.get("cache-control") === "private, no-store",
    );
    const head = await fetch(STORE + "/api/pagaqr/cron", {
      method: "HEAD",
      headers: { authorization: `Bearer ${CRON}` },
    });
    check("HEAD al cron con el secreto → 405, sin ejecutar", head.status === 405);
    const trace = await raw("TRACE", "/api/pagaqr/charge");
    check("TRACE lo rechaza el servidor antes de la ruta", trace.status >= 400, `HTTP ${trace.status}`);

    // The payment, end to end with the simulator.
    const charge = await fetch(STORE + "/api/pagaqr/charge", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: STORE, cookie },
      body: JSON.stringify({ orderId: order.id, orderVersion: order.version, channel: "qr" }),
    });
    check("cobro QR → 201", charge.status === 201, `HTTP ${charge.status}`);
    const qr = await fetch(`${STORE}/api/pagaqr/orders/${order.id}/qr?r=1`, { headers: { cookie } });
    check("el QR se sirve como PNG", qr.status === 200 && qr.headers.get("content-type") === "image/png");
    const latest = pey.creations().at(-1);
    const { transactionId } = pey.pay(latest.id);
    const delivered = await pey.deliverWebhook(transactionId, 5000);
    check("el aviso firmado se acepta", delivered.status < 300, `HTTP ${delivered.status}`);
    const paid = await fetch(STORE + statusPath, { headers: { cookie } });
    check("el pedido queda pagado", JSON.stringify(await paid.json()) === '{"state":"paid"}');
    const cron = await fetch(STORE + "/api/pagaqr/cron", { headers: { authorization: `Bearer ${CRON}` } });
    const counts = await cron.json();
    check(
      "el cron entrega el pedido una vez",
      cron.status === 200 && counts.fulfilled === 1,
      JSON.stringify(counts),
    );
    const again = await (
      await fetch(STORE + "/api/pagaqr/cron", { headers: { authorization: `Bearer ${CRON}` } })
    ).json();
    check("una segunda corrida no entrega de nuevo", again.fulfilled === 0, JSON.stringify(again));
  } finally {
    store.kill();
    await pey.close();
    await new Promise((r) => setTimeout(r, 1000));
    await admin(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`).catch(() => undefined);
  }
  const failed = results.filter((r) => !r.ok).length;
  process.stdout.write(`\n${results.length - failed} de ${results.length} comprobaciones en verde\n`);
  process.exitCode = failed === 0 ? 0 : 1;
}

void main().catch((cause) => {
  process.stderr.write(`The HTTP check could not run: ${String(cause)}\n`);
  process.exitCode = 1;
});
