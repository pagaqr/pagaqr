import { expect, test } from "@playwright/test";
import { withGeneratedStore } from "../../../packages/mcp/test/generated-store-fixture.js";
import { observePolicy } from "./support/observations.js";
import { createBuyerOrder } from "./support/storefront.js";

test("pays from the storefront installed by the MCP", async ({ browser }) => {
  test.setTimeout(240_000);
  await withGeneratedStore(async ({ origin, pey }) => {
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
      policy.assertClean();
    } finally {
      await context.close();
    }
  });
});
