import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import type { startPeyMock } from "../../check/src/pey-mock/index.js";
import { sentinels } from "../../../apps/demo/e2e/support/environment.js";
import { documentScriptNonces } from "../../../test/setup/document-scripts.js";
import { FIXTURE_DELIVERY, FIXTURE_PRIVACY_NOTICE, withGeneratedStore } from "./generated-store-fixture.js";

const CACHE = "private, no-store";
// The buyer accepts the merchant's own terms, so their version names that exact text.
const TERMS = "2026-12-04." + createHash("sha256").update(FIXTURE_DELIVERY).digest("hex").slice(0, 12);

async function createOrder(origin: string) {
  const response = await fetch(origin + "/api/store/orders", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ productId: "cafe-chiapas", quantity: 1 }],
      acceptedOffer: { termsVersion: TERMS, totalCentavos: 18500 },
    }),
  });
  expect(response.status).toBe(201);
  const session = response.headers.get("set-cookie")?.split(";")[0];
  if (!session) throw new Error("Missing buyer session");
  const order = (await response.json()) as { id: string; version: number; totalCentavos: number };
  return { order, session };
}

function expectPolicy(headers: Headers, html: string) {
  const policy = headers.get("content-security-policy");
  expect(policy ?? "", "generated production document carries the policy").toContain("'strict-dynamic'");
  expect(policy).not.toContain("'unsafe-inline'");
  expect(policy).not.toContain("'unsafe-eval'");
  const nonce = /'nonce-([^']+)'/.exec(policy ?? "")?.[1];
  expect(nonce, "the policy carries a nonce").toBeTruthy();
  const scripts = documentScriptNonces(html);
  expect(scripts.length).toBeGreaterThan(0);
  for (const actual of scripts) expect(actual).toBe(nonce);
  return nonce;
}

async function expectCheckout(
  origin: string,
  session: string,
  orderId: string,
  privateValues: readonly string[],
  totalCentavos: number,
) {
  const url = `${origin}/pedido/${orderId}`;
  const page = await fetch(url, { headers: { Cookie: session } });
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html, "generated order mounts the buyer checkout").toContain("Pagarás a:");
  expect(html).toContain("Origen Café S.A. de C.V.");
  expect(html).toContain(FIXTURE_PRIVACY_NOTICE.controller);
  expect(html).toContain(FIXTURE_DELIVERY);
  expect(html).not.toContain("Los productos no se envían");
  expect(html).toContain("mailto:" + FIXTURE_PRIVACY_NOTICE.contact + "?subject=");
  expect(html).not.toContain("pagarqr@gmail.com");
  expect(html).toContain('data-privacy-notice-version="' + FIXTURE_PRIVACY_NOTICE.version + '"');
  expect(html).toContain(
    Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(totalCentavos / 100),
  );
  for (const value of privateValues) expect(html.includes(value)).toBe(false);
  const nonce = expectPolicy(page.headers, html);
  const again = await fetch(url, { headers: { Cookie: session } });
  expect(expectPolicy(again.headers, await again.text())).not.toBe(nonce);
  const css = [...html.matchAll(/href="([^"]+\.css)"/g)];
  expect(css.length).toBeGreaterThan(0);
  const sheets = await Promise.all(
    css.map(async ([, path]) => {
      const response = await fetch(new URL(path ?? "", origin));
      expect(response.ok).toBe(true);
      return response.text();
    }),
  );
  expect(sheets.join("\n")).toContain(".pagaqr-amount");
  const stranger = await fetch(url);
  expect(stranger.status).toBe(404);
  await stranger.body?.cancel();
}

async function exerciseRoutes(origin: string, pey: Awaited<ReturnType<typeof startPeyMock>>, seed: string) {
  const values = sentinels(seed);
  const { order, session } = await createOrder(origin);
  const second = await createOrder(origin);
  await expectCheckout(
    origin,
    session,
    order.id,
    [values.apiKey, values.webhookSecret, values.phoneKey, values.cron, values.clabe],
    order.totalCentavos,
  );
  const path = `${origin}/api/pagaqr/orders/${order.id}`;
  const headers = { Cookie: session };
  const foreign = await fetch(path + "/status", { headers: { Cookie: second.session } });
  expect(foreign.status).toBe(404);
  expect(foreign.headers.get("cache-control")).toBe(CACHE);
  await foreign.body?.cancel();
  const invalidMethod = await fetch(path + "/qr", { method: "POST", headers });
  expect(invalidMethod.status).toBe(405);
  expect(invalidMethod.headers.get("allow")).toBe("GET");
  await invalidMethod.body?.cancel();
  const charge = async (
    id: string,
    version: number,
    cookie: string,
    input: object,
    expected = 201,
    noticeVersion?: string,
  ) => {
    const response = await fetch(origin + "/api/pagaqr/charge", {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cookie,
        "Content-Type": "application/json",
        ...(noticeVersion ? { "X-PagaQR-Privacy-Notice": noticeVersion } : {}),
      },
      body: JSON.stringify({ orderId: id, orderVersion: version, ...input }),
    });
    expect(response.status, await response.text()).toBe(expected);
    expect(response.headers.get("cache-control")).toBe(CACHE);
  };
  await charge(order.id, order.version, session, { channel: "qr" });
  const png = await fetch(path + "/qr", { headers });
  expect(png.status).toBe(200);
  expect(png.headers.get("content-type")).toContain("image/png");
  expect([...new Uint8Array(await png.arrayBuffer()).slice(1, 4)]).toEqual([80, 78, 71]);
  const [qr] = pey.creations();
  expect(qr).toMatchObject({ path: "/codi/qr" });
  if (!qr) throw new Error("QR was not issued");
  expect((await pey.deliverWebhook(pey.pay(qr.id).transactionId, 5_000)).ok).toBe(true);
  const paid = await fetch(path + "/status", { headers });
  expect(await paid.json()).toMatchObject({ state: "paid" });
  const cron = origin + "/api/pagaqr/cron";
  const denied = await fetch(cron);
  expect(denied.status).toBe(401);
  await denied.body?.cancel();
  const job = await fetch(cron, { headers: { Authorization: "Bearer " + values.cron } });
  expect(await job.json()).toMatchObject({ fulfilled: 1 });
  const timeline = await fetch(path + "/timeline", { headers });
  expect(timeline.status).toBe(200);
  expect(await timeline.text()).toContain("Entrega acusada");
  const phonePage = await fetch(origin + "/pedido/" + second.order.id, {
    headers: { Cookie: second.session },
  });
  expect(phonePage.status).toBe(200);
  const noticeVersion = /data-privacy-notice-version="([^"]+)"/.exec(await phonePage.text())?.[1];
  expect(noticeVersion).toBe(FIXTURE_PRIVACY_NOTICE.version);
  const privacy = await fetch(origin + "/privacidad");
  expect(privacy.status).toBe(200);
  const fullNotice = await privacy.text();
  expect(fullNotice).toContain(FIXTURE_PRIVACY_NOTICE.address);
  expect(fullNotice).toContain(FIXTURE_PRIVACY_NOTICE.contact);
  expect(fullNotice).toContain(FIXTURE_PRIVACY_NOTICE.text);
  expect(fullNotice).not.toContain("pagarqr@gmail.com");
  const phoneCharge = { channel: "push", phone: values.phone };
  await charge(second.order.id, second.order.version, second.session, phoneCharge, 400);
  await charge(second.order.id, second.order.version, second.session, phoneCharge, 400, "older-notice");
  await charge(second.order.id, second.order.version, second.session, phoneCharge, 202, noticeVersion);
  const pushStatus = await fetch(origin + "/api/pagaqr/orders/" + second.order.id + "/status", {
    headers: { Cookie: second.session },
  });
  expect(await pushStatus.json()).toMatchObject({ state: "charge_issued", channel: "push" });
  expect(
    pey
      .requests()
      .filter((entry) => entry.method === "POST")
      .map((entry) => entry.path),
  ).toEqual(["/codi/qr", "/codi/pn"]);
}

function checkSecretSelection(cwd: string, env: NodeJS.ProcessEnv) {
  const script = [
    'import { parsePaymentConfig } from "./src/pagaqr/config.ts";',
    "const { PEY_WEBHOOK_SECRET, ...rest } = process.env;",
    "const result = (options) => parsePaymentConfig({ ...rest, PEY_WEBHOOK_SECRET, ...options }).ok;",
    'process.stdout.write(JSON.stringify([result({}), result({ PEY_WEBHOOK_SECRETS: "" }),',
    'result({ PAGAQR_ENVIRONMENT: "production", DATABASE_URL: "postgres://app:fixture@db.example.test/orders?sslmode=verify-full", PEY_BASE_URL: "https://api.pey.mx", PAGAQR_STORE_ORIGIN: "https://store.example.com" }),',
    'result({ PEY_WEBHOOK_SECRETS: PEY_WEBHOOK_SECRET, PEY_WEBHOOK_SECRET: "invalid" })]));',
  ].join("\n");
  const result = execFileSync(
    process.execPath,
    ["--conditions=react-server", "--input-type=module", "--eval", script],
    {
      cwd,
      env,
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  expect(JSON.parse(result), "local capture is a fallback only for a missing test list").toEqual([
    true,
    false,
    false,
    true,
  ]);
}

test(
  "builds the installed template and pays through the generated routes",
  { timeout: 240_000 },
  async () => {
    await withGeneratedStore(async ({ origin, pey, seed, cwd, env }) => {
      checkSecretSelection(cwd, env);
      await exerciseRoutes(origin, pey, seed);
    });
  },
);
