import { createServer } from "node:http";
import { once } from "node:events";
import { join } from "node:path";
import { expect } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { contractExamples } from "../../../packages/checkout-react/test/fixtures/contract-examples.js";
import type { ExampleName } from "../../../packages/checkout-react/test/fixtures/contract-examples.js";
import { fingerprint } from "./support/environment.js";
import { DEMO_ROOT, test } from "./support/fixture.js";
import type { Store } from "./support/fixture.js";
import { observePolicy, privacyInventory } from "./support/observations.js";
import { HOST } from "./support/production.js";
import { createBuyerOrder } from "./support/storefront.js";

const CHARGE = "/api/pagaqr/charge";
const ABSENT = "AAAAAAAAAAAAAAAAAAAAAA";
const qrButton = (page: Page) => page.getByRole("button", { name: "Pagar con QR", exact: true });
const qrImage = (page: Page) => page.getByRole("img", { name: "Código QR para pagar con CoDi" });
const statusPath = (orderId: string) => `/api/pagaqr/orders/${orderId}/status`;
const qrPath = (orderId: string) => `/api/pagaqr/orders/${orderId}/qr`;
const matches = (response: Response, path: string, method: string) =>
  new URL(response.url()).pathname === path && response.request().method() === method;

async function expectContract(response: Response, name: ExampleName) {
  const example = contractExamples[name].response;
  expect(response.status(), name).toBe(example.status);
  const headers = response.headers();
  for (const [header, value] of Object.entries(example.headers)) {
    const actual = headers[header.toLowerCase()];
    if (header === "Content-Type") expect(actual, name).toContain(value);
    else expect(actual, name).toBe(value);
  }
  if (example.body === "png") {
    expect([...(await response.body()).subarray(1, 4)], name).toEqual([0x50, 0x4e, 0x47]);
    return;
  }
  const body = (await response.json()) as Record<string, unknown>;
  const expected = example.body as Record<string, unknown>;
  expect(Object.keys(body).sort(), name).toEqual(Object.keys(expected).sort());
  for (const [key, value] of Object.entries(expected)) {
    if (key === "expiresAt") expect(Date.parse(String(body[key])), name).toBeGreaterThan(0);
    else expect(body[key], name).toEqual(value);
  }
}

async function chargeClick(page: Page, click: () => Promise<void>) {
  const [response] = await Promise.all([page.waitForResponse((r) => matches(r, CHARGE, "POST")), click()]);
  return response;
}

async function payByQr(page: Page, id: string) {
  // Bounded waits, so a QR the browser never loads (a policy that blocks it, a broken route) fails as an
  // assertion that names it instead of as the test's own timeout.
  const stored = page
    .waitForResponse((r) => matches(r, qrPath(id), "GET"), { timeout: 10_000 })
    .catch(() => undefined);
  const response = await chargeClick(page, () => qrButton(page).click());
  await expectContract(response, "charge-qr");
  expect(response.request().postDataJSON()).not.toHaveProperty("phone");
  const qr = await stored;
  expect(qr, "the browser requests the QR image").toBeDefined();
  if (qr) await expectContract(qr, "qr-image");
  const image = qrImage(page);
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("src", new RegExp(qrPath(id)));
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth), {
      message: "the QR image loads",
      timeout: 10_000,
    })
    .toBeGreaterThan(0);
  return qr ? qr.body() : Buffer.alloc(0);
}

async function payByPush(page: Page, phone: string, afterEntry?: () => Promise<void>) {
  await page.getByRole("button", { name: "Recibir el cobro en mi celular" }).click();
  await page.getByLabel("Tu celular").fill(phone);
  await afterEntry?.();
  await page.getByRole("checkbox", { name: "Autorizo usar mi celular para enviar este cobro" }).check();
  const response = await chargeClick(page, () =>
    page.getByRole("button", { name: "Enviar el cobro" }).click(),
  );
  await expectContract(response, "charge-push-sent");
  expect((response.request().postDataJSON() as { phone?: string }).phone === phone).toBe(true);
  await expect(page.getByRole("heading", { name: "Revisa la app de tu banco" })).toBeVisible();
  await expect(qrImage(page)).toHaveCount(0);
}

function expectOneProviderPost(shop: Store, path: "/codi/qr" | "/codi/pn") {
  const sends = shop.pey.requests().filter((request) => request.method === "POST" && request.path === path);
  expect(sends, `provider POST count after payment for ${path}`).toHaveLength(1);
}

async function seesPaid(page: Page, shop: Store, chargeId: string, orderId: string) {
  const before = await page.evaluate(() => performance.timeOrigin);
  const observed: Response[] = [];
  const collect = (reply: Response) => {
    if (matches(reply, statusPath(orderId), "GET")) observed.push(reply);
  };
  page.on("response", collect);
  try {
    const { transactionId } = shop.pey.pay(chargeId);
    expect((await shop.pey.deliverWebhook(transactionId, 5_000)).ok, "signed notice").toBe(true);
    await expect(page.getByRole("heading", { name: "Pagado", exact: true })).toBeVisible({ timeout: 15_000 });
    const latest = observed.at(-1);
    expect(latest, "browser poll after payment").toBeDefined();
    if (latest) await expectContract(latest, "status-paid");
    expect(await page.evaluate(() => performance.timeOrigin), "same document after payment").toBe(before);
  } finally {
    page.off("response", collect);
  }
}

test("pays an order by QR and sees it paid without reloading", async ({ page, shop }, info) => {
  const policy = await observePolicy(page.context());
  const order = await createBuyerOrder(page);
  const total = order.checkout.locator(".pagaqr-amount");
  await expect(order.checkout.getByText("Pagarás a:", { exact: true })).toBeVisible();
  await expect(
    order.checkout.getByText(
      "Es un cobro real. Tu banco mostrará como titular a la cuenta de prueba de pey.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(total).toHaveText(order.total);
  await expect(order.checkout.getByRole("link", { name: "Aviso de privacidad integral" })).toBeVisible();
  await payByQr(page, order.id);
  const [created] = shop.pey.creations();
  expect(shop.pey.creations()).toHaveLength(1);
  expect(created?.path).toBe("/codi/qr");
  if (!created) throw new Error("No QR charge was created");
  await seesPaid(page, shop, created.id, order.id);
  expectOneProviderPost(shop, "/codi/qr");
  await info.attach("browser diagnostics", {
    body: JSON.stringify(policy.diagnostics()),
    contentType: "application/json",
  });
  policy.assertClean();

  const timelinePath = `/api/pagaqr/orders/${order.id}/timeline`;
  const [timeline] = await Promise.all([
    page.waitForResponse((reply) => matches(reply, timelinePath, "GET")),
    page.getByRole("link", { name: "Ver cronología del pago" }).click(),
  ]);
  expect(timeline.status()).toBe(200);
  expect(timeline.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  expect(timeline.headers()["cache-control"]).toBe("private, no-store");
  expect(timeline.headers()["x-content-type-options"]).toBe("nosniff");
  await expect(page.getByText("Pago confirmado", { exact: false })).toBeVisible();
});

test("pays an order by phone push", async ({ page, shop }, info) => {
  const policy = await observePolicy(page.context());
  const order = await createBuyerOrder(page);
  await payByPush(page, shop.values.phone);
  const [created] = shop.pey.creations();
  expect(shop.pey.creations()).toHaveLength(1);
  expect(created).toMatchObject({ path: "/codi/pn", phoneFingerprint: fingerprint(shop.values.phone) });
  expect(created?.phoneFingerprint, "fingerprint differs for another valid phone").not.toBe(
    fingerprint("6" + shop.values.phone.slice(1)),
  );
  if (!created) throw new Error("No phone charge was created");
  await seesPaid(page, shop, created.id, order.id);
  expectOneProviderPost(shop, "/codi/pn");
  await info.attach("browser diagnostics", {
    body: JSON.stringify(policy.diagnostics()),
    contentType: "application/json",
  });
  policy.assertClean();
});

test("enforces the production nonce before storefront scripts run", async ({ page }) => {
  const policy = await observePolicy(page.context());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Elige tu café" })).toBeVisible();
  policy.assertClean();
});

test("blocks an inline script without the nonce", async ({ page }) => {
  const policy = await observePolicy(page.context());
  const order = await createBuyerOrder(page);
  expect(policy.violations).toEqual([]);
  await page.route(
    `**${order.path}`,
    async (route) => {
      const original = await route.fetch();
      const html = await original.text();
      const headers = original.headers();
      delete headers["content-length"];
      delete headers["content-encoding"];
      await route.fulfill({
        response: original,
        headers,
        body: html.replace("</body>", "<script>window.inlineProbe = 1</script></body>"),
      });
      await original.dispose();
    },
    { times: 1 },
  );
  await page.reload();
  const ran = await page.evaluate(() => (window as Window & { inlineProbe?: number }).inlineProbe);
  expect(ran, "a script without the nonce must not execute").toBeUndefined();
  await expect
    .poll(() => policy.violations)
    .toEqual([{ directive: expect.stringMatching(/^script-src/), blocked: "inline" }]);
});

async function postFromPage(page: Page, body: unknown, path = CHARGE, crossOrigin = false) {
  const reply = page.waitForResponse((r) => matches(r, new URL(path, page.url()).pathname, "POST"));
  const [response] = await Promise.all([
    reply,
    page.evaluate(
      async ({ target, input, cross }) => {
        const received = await fetch(target, {
          method: "POST",
          mode: cross ? "cors" : "same-origin",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        await received.arrayBuffer();
      },
      { target: path, input: body, cross: crossOrigin },
    ),
  ]);
  return response;
}

async function checkForeignOrder(page: Page, path: string, orderId: string, orderVersion: number) {
  const foreign = await page.goto(path);
  expect(foreign?.status()).toBe(404);
  const visible = await page.locator("body").innerText();
  expect((await page.goto(`/pedido/${ABSENT}`))?.status()).toBe(404);
  expect(await page.locator("body").innerText()).toBe(visible);
  await expectContract(
    await postFromPage(page, { orderId, orderVersion, channel: "qr" }),
    "charge-order-not-found",
  );
  await expectContract(
    await postFromPage(page, { orderId: ABSENT, orderVersion, channel: "qr" }),
    "charge-order-not-found",
  );
}

test("refuses a charge from another origin", async ({ page, shop }) => {
  const order = await createBuyerOrder(page);
  const foreign = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Another origin</title>");
  });
  try {
    await once(foreign.listen(0, HOST), "listening");
    const address = foreign.address();
    if (!address || typeof address === "string") throw new Error("Foreign origin did not get a port");
    const origin = `http://${HOST}:${address.port}`;
    const target = shop.url + CHARGE;
    const other = await page.context().newPage();
    await other.goto(origin);
    const payload = { orderId: order.id, orderVersion: order.version, channel: "qr" };
    const reached: { foreign: boolean; cookie: boolean }[] = [];
    const normal = await other.evaluate(
      async ({ target, payload }) => {
        try {
          return (
            await fetch(target, {
              method: "POST",
              credentials: "include",
              mode: "cors",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            })
          ).status;
        } catch {
          return "browser blocked";
        }
      },
      { target, payload },
    );
    expect(normal).toBe("browser blocked");
    expect(shop.pey.creations()).toHaveLength(0);

    // Make the preflight succeed only in the test so the storefront must handle the real POST.
    const cors = {
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
    };
    await other.route(target, async (route) => {
      if (route.request().method() === "OPTIONS") {
        await route.fulfill({
          status: 204,
          headers: {
            ...cors,
            "access-control-allow-methods": "POST",
            "access-control-allow-headers": "content-type",
          },
        });
      } else {
        const request = route.request();
        reached.push({
          foreign: (await request.headerValue("origin")) === origin,
          cookie: !!(await request.headerValue("cookie")),
        });
        const response = await route.fetch({ maxRedirects: 0 });
        await route.fulfill({ response, headers: { ...response.headers(), ...cors } });
      }
    });
    await expectContract(await postFromPage(other, payload, target, true), "charge-forbidden");
    expect(reached).toEqual([{ foreign: true, cookie: true }]);
    expect(shop.pey.creations()).toHaveLength(0);
  } finally {
    if (foreign.listening) await new Promise<void>((resolve) => foreign.close(() => resolve()));
  }
});

test("shows no sentinel value on success or error", async ({ page, browser, shop }) => {
  test.setTimeout(75_000);
  const inventory = privacyInventory(shop.values);
  const flushMain = await inventory.watch(page.context());
  const outsider = await browser.newContext({ baseURL: shop.url });
  const flushOther = await inventory.watch(outsider);
  const redirect = createServer((request, response) => {
    if (request.url === "/jump") {
      response.writeHead(307, { Location: "/destination" }).end();
    } else {
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.end("Redirect reached");
    }
  });
  try {
    const qr = await createBuyerOrder(page);
    await payByQr(page, qr.id);
    const createdQr = shop.pey.creations().at(-1);
    if (!createdQr) throw new Error("No QR charge was created");
    await seesPaid(page, shop, createdQr.id, qr.id);
    const push = await createBuyerOrder(page);
    await payByPush(page, shop.values.phone, () => inventory.inspectPhoneEntry(page));
    const createdPush = shop.pey.creations().at(-1);
    if (!createdPush) throw new Error("No phone charge was created");
    await seesPaid(page, shop, createdPush.id, push.id);

    const rejected = await createBuyerOrder(page);
    const providerError = {
      error: {
        type: "INVALID_REQUEST",
        requestId: "synthetic-request",
        message: Object.values(shop.values).join(" "),
      },
    };
    shop.pey.script("POST", "/codi/qr", [{ kind: "respond", status: 400, body: providerError }]);
    await expectContract(await chargeClick(page, () => qrButton(page).click()), "charge-gateway-rejected");
    const refused = "No se creó ningún cobro. Si lo pediste al celular, revisa que tenga CoDi o paga con QR.";
    await expect(rejected.checkout.getByRole("status")).toHaveText(refused);
    // The server reads a refused charge as expired: the explanation and the choice outlive that read.
    const read = await page.waitForResponse((response) => response.url().endsWith(`/${rejected.id}/status`));
    expect(await read.json()).toEqual({ state: "expired" });
    await expect(rejected.checkout.getByRole("status")).toHaveText(refused);
    await expect(qrButton(page)).toBeVisible();

    const uncertain = await createBuyerOrder(page);
    shop.pey.script("POST", "/codi/qr", [{ kind: "respond", status: 503, body: providerError }]);
    await expectContract(await chargeClick(page, () => qrButton(page).click()), "charge-uncertain");
    await expect(page.getByRole("heading", { name: "Estamos confirmando con tu banco" })).toBeVisible();
    await expectContract(
      await postFromPage(page, { orderId: uncertain.id, amount: 1 }),
      "charge-invalid-request",
    );

    expect(shop.pey.creations()).toHaveLength(2);
    await checkForeignOrder(await outsider.newPage(), uncertain.path, uncertain.id, uncertain.version);
    expect(shop.pey.creations()).toHaveLength(2);

    await once(redirect.listen(0, HOST), "listening");
    const address = redirect.address();
    if (!address || typeof address === "string") throw new Error("No loopback redirect port was allocated");
    const following = await outsider.newPage();
    const destination = await following.goto(`http://${HOST}:${address.port}/jump`);
    expect(destination?.status()).toBe(200);
    expect(new URL(following.url()).pathname).toBe("/destination");
  } finally {
    try {
      await Promise.all([flushMain(), flushOther()]);
    } finally {
      await Promise.all([page.context().close(), outsider.close()]);
      if (redirect.listening) {
        redirect.closeAllConnections();
        await new Promise<void>((resolve) => redirect.close(() => resolve()));
      }
    }
  }
  await inventory.check(join(DEMO_ROOT, ".next", "static"), await shop.stop());
});

async function expireIssuedQr(shop: Store, orderId: string) {
  const changed = await shop.pool.query(
    "UPDATE pagaqr_attempts SET expires_at = clock_timestamp() - interval '1 second' WHERE order_id = $1 AND state = 'charge_issued'",
    [orderId],
  );
  expect(changed.rowCount).toBe(1);
}

test("charges again after the QR expires", async ({ page, shop }) => {
  const order = await createBuyerOrder(page);
  const originalPng = await payByQr(page, order.id);
  await expireIssuedQr(shop, order.id);
  const expired = await page.evaluate(async (path) => {
    const response = await fetch(path, { mode: "same-origin" });
    return { status: response.status, body: (await response.json()) as unknown };
  }, statusPath(order.id));
  const expected = contractExamples["status-expired"].response;
  expect(expired, "the store reports the expired attempt").toEqual({
    status: expected.status,
    body: expected.body,
  });
  await expectContract(
    await postFromPage(page, { orderId: order.id, orderVersion: order.version, channel: "qr" }),
    "charge-qr",
  );
  const replacementQr = page
    .waitForResponse((r) => matches(r, qrPath(order.id), "GET"), { timeout: 10_000 })
    .catch(() => undefined);
  await page.reload();
  await expect
    .poll(() => qrImage(page).evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  const replacement = await replacementQr;
  expect(replacement, "the browser requests the replacement image").toBeDefined();
  if (replacement) {
    await expectContract(replacement, "qr-image");
    expect((await replacement.body()).equals(originalPng), "replacement PNG differs byte for byte").toBe(
      false,
    );
  }
  const [old, next] = shop.pey.creations();
  expect(shop.pey.creations()).toHaveLength(2);
  expect(next?.path).toBe("/codi/qr");
  expect(next?.id).not.toBe(old?.id);
  if (!next) throw new Error("No replacement QR was created");
  await seesPaid(page, shop, next.id, order.id);
});

test("reopens the expired checkout and pays the replacement through the UI", async ({ page, shop }) => {
  const order = await createBuyerOrder(page);
  await payByQr(page, order.id);
  await expireIssuedQr(shop, order.id);
  const retry = page.getByRole("button", { name: "Generar otro cobro" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  const refreshed = page.waitForResponse((response) => matches(response, statusPath(order.id), "GET"));
  await retry.click();
  await expectContract(await refreshed, "status-expired");
  await expect(qrButton(page)).toBeVisible({ timeout: 6_000 });
  await expect(page.getByRole("button", { name: "Recibir el cobro en mi celular" })).toBeVisible();
  await payByQr(page, order.id);
  const [original, replacement] = shop.pey.creations();
  expect(shop.pey.creations()).toHaveLength(2);
  expect(replacement?.path).toBe("/codi/qr");
  expect(replacement?.id).not.toBe(original?.id);
  if (!replacement) throw new Error("The checkout did not create its replacement");
  await seesPaid(page, shop, replacement.id, order.id);
});
