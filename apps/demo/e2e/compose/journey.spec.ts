import { expect, test as base } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { sentinels } from "../support/environment.js";
import { observePolicy } from "../support/observations.js";
import { createBuyerOrder } from "../support/storefront.js";
import { composeStack, control, sql } from "./stack.js";
import type { ComposeStack } from "./stack.js";

interface Creation {
  readonly path: string;
  readonly id: string;
}

const test = base.extend<{ stack: ComposeStack }>({
  stack: async ({ browserName }, use) => {
    if (browserName !== "chromium") throw new Error("The Compose browser tests use Chromium only");
    await use(composeStack());
  },
  baseURL: async ({ stack }, use) => {
    await use(stack.url);
  },
});

const values = () => sentinels(process.env["PAGAQR_E2E_RUN"] ?? "");
const paid = (page: Page) => page.getByRole("heading", { name: "Pagado", exact: true });
const statusOf = (page: Page, orderId: string) =>
  page.evaluate(async (path) => {
    const response = await fetch(path, { mode: "same-origin" });
    return ((await response.json()) as { status?: string }).status;
  }, `/api/pagaqr/orders/${orderId}/status`);

async function issueQr(page: Page, stack: ComposeStack) {
  const order = await createBuyerOrder(page);
  await page.getByRole("button", { name: "Pagar con QR", exact: true }).click();
  const image = page.getByRole("img", { name: "Código QR para pagar con CoDi" });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth), { message: "the QR image loads" })
    .toBeGreaterThan(0);
  const creations = await control<Creation[]>(stack, "GET", "/creations");
  const charge = creations.at(-1);
  expect(charge?.path).toBe("/codi/qr");
  if (!charge) throw new Error("The simulator received no QR charge");
  const { transactionId } = await control<{ transactionId: string }>(stack, "POST", `/pay/${charge.id}`);
  return { order, transactionId };
}

async function runCron(stack: ComposeStack) {
  const response = await fetch(stack.url + "/api/pagaqr/cron", {
    headers: { authorization: "Bearer " + values().cron },
    signal: AbortSignal.timeout(15_000),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as { fulfilled: number };
}

test("pays by QR, confirms and delivers once despite a redelivered notice, and stays paid", async ({
  page,
  stack,
}) => {
  const policy = await observePolicy(page.context());
  const { order, transactionId } = await issueQr(page, stack);
  const first = await control<{ status: number }>(stack, "POST", `/deliver/${transactionId}`);
  expect(first.status, "signed notice").toBe(200);
  await expect(paid(page)).toBeVisible({ timeout: 15_000 });

  const again = await control<{ status: number }>(stack, "POST", `/deliver/${transactionId}`);
  expect(again.status, "redelivered notice").toBe(200);
  expect(sql(stack, "SELECT count(*) FROM pagaqr_confirmations WHERE order_id = $1", order.id)).toBe("1");

  const delivered = (await runCron(stack)).fulfilled + (await runCron(stack)).fulfilled;
  expect(delivered, "deliveries reported by two scheduler runs").toBe(1);
  expect(
    sql(
      stack,
      "SELECT count(*) FROM pagaqr_fulfillments WHERE order_id = $1 AND acknowledged_at IS NOT NULL",
      order.id,
    ),
  ).toBe("1");
  expect(
    sql(
      stack,
      "SELECT count(*) FROM store_orders WHERE order_id = $1 AND fulfilled_at IS NOT NULL",
      order.id,
    ),
  ).toBe("1");

  await page.reload();
  await expect(paid(page)).toBeVisible();
  policy.assertClean();
});

test("never confirms a notice whose signature does not verify", async ({ page, stack }) => {
  const { order, transactionId } = await issueQr(page, stack);
  const forged = await control<{ status: number }>(stack, "POST", `/deliver-forged/${transactionId}`);
  expect(forged.status, "forged notice").toBeGreaterThanOrEqual(400);
  expect(sql(stack, "SELECT count(*) FROM pagaqr_confirmations WHERE order_id = $1", order.id)).toBe("0");
  expect(await statusOf(page, order.id)).not.toBe("paid");
  await expect(paid(page)).toHaveCount(0);
});

test("answers 404 for an order created in another buyer session", async ({ page, browser, stack }) => {
  const order = await createBuyerOrder(page);
  const outsider = await browser.newContext({ baseURL: stack.url });
  try {
    const foreign = await (await outsider.newPage()).goto(order.path);
    expect(foreign?.status()).toBe(404);
  } finally {
    await outsider.close();
  }
});

function needles(value: string) {
  const bytes = Buffer.from(value);
  return [value, encodeURIComponent(value), bytes.toString("base64"), bytes.toString("base64url")];
}

/** Scans every response the browser receives and reports only labels, never a value. */
function watchClientResources(context: BrowserContext, secrets: Record<string, string>) {
  const findings = new Set<string>();
  const reads: Promise<void>[] = [];
  let scanned = 0;
  context.on("response", (response) => {
    reads.push(
      (async () => {
        const body = await response.body().catch(() => Buffer.alloc(0));
        const surface = Buffer.concat([Buffer.from(JSON.stringify(await response.allHeaders())), body]);
        scanned++;
        for (const [label, value] of Object.entries(secrets))
          if (needles(value).some((needle) => surface.includes(needle))) findings.add(label);
      })(),
    );
  });
  return async () => {
    await Promise.all(reads);
    return { scanned, findings: [...findings] };
  };
}

test("keeps keys and canaries out of every resource the client receives", async ({ page, stack }) => {
  const finish = watchClientResources(page.context(), { ...values(), controlToken: stack.token });
  const { transactionId } = await issueQr(page, stack);
  await control(stack, "POST", `/deliver/${transactionId}`);
  await expect(paid(page)).toBeVisible({ timeout: 15_000 });
  const { scanned, findings } = await finish();
  expect(scanned, "observed client resources").toBeGreaterThan(5);
  expect(findings, "secrets found in client resources").toEqual([]);
});
