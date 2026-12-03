import { test } from "./support/fixture.js";
import { createBuyerOrder } from "./support/storefront.js";

test("creates an order from the production storefront", async ({ page }) => {
  await createBuyerOrder(page);
});
