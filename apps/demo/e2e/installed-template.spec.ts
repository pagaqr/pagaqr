import { expect, test } from "@playwright/test";
import {
  FIXTURE_PRIVACY_NOTICE,
  withGeneratedStore,
} from "../../../packages/mcp/test/generated-store-fixture.js";
import { sentinels } from "./support/environment.js";
import { observePolicy } from "./support/observations.js";
import { createBuyerOrder } from "./support/storefront.js";

test("pays from the storefront installed by the MCP", async ({ browser }) => {
  test.setTimeout(240_000);
  await withGeneratedStore(async ({ origin, pey, seed }) => {
    const context = await browser.newContext({ baseURL: origin });
    const policy = await observePolicy(context);
    try {
      const page = await context.newPage();
      const order = await createBuyerOrder(page);
      await expect(order.checkout.locator(".pagaqr-amount")).toHaveText(order.total);
      const [response] = await Promise.all([
        page.waitForResponse((reply) => new URL(reply.url()).pathname === "/api/pagaqr/charge"),
        page.getByRole("button", { name: "Pagar con QR", exact: true }).click(),
      ]);
      expect(response.status()).toBe(201);
      const image = page.getByRole("img", { name: "Código QR para pagar con CoDi" });
      await expect
        .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
        .toBeGreaterThan(0);
      const [charge] = pey.creations();
      expect(pey.creations()).toHaveLength(1);
      expect(charge?.path).toBe("/codi/qr");
      if (!charge) throw new Error("The checkout did not ask pey for a QR");
      expect((await pey.deliverWebhook(pey.pay(charge.id).transactionId, 5_000)).ok).toBe(true);
      await expect(page.getByRole("heading", { name: "Pagado", exact: true })).toBeVisible();

      const pushOrder = await createBuyerOrder(page);
      await expect(pushOrder.checkout).toContainText(FIXTURE_PRIVACY_NOTICE.controller);
      await page.getByRole("button", { name: "Recibir el cobro en mi celular" }).click();
      await page.getByLabel("Tu celular").fill(sentinels(seed).phone);
      const consent = page.getByRole("checkbox", { name: "Autorizo usar mi celular para enviar este cobro" });
      await expect(consent).not.toBeChecked();
      await consent.check();
      const [push] = await Promise.all([
        page.waitForResponse((reply) => new URL(reply.url()).pathname === "/api/pagaqr/charge"),
        page.getByRole("button", { name: "Enviar el cobro" }).click(),
      ]);
      expect(push.status()).toBe(202);
      expect(push.request().headers()["x-pagaqr-privacy-notice"]).toBe(FIXTURE_PRIVACY_NOTICE.version);
      const issued = pey.creations().at(-1);
      expect(issued?.path).toBe("/codi/pn");
      if (!issued) throw new Error("The installed checkout did not send the push");
      expect((await pey.deliverWebhook(pey.pay(issued.id).transactionId, 5_000)).ok).toBe(true);
      await expect(page.getByRole("heading", { name: "Pagado", exact: true })).toBeVisible();
      policy.assertClean();
    } finally {
      await context.close();
    }
  });
});
