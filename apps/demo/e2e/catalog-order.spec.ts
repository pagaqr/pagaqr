import { expect } from "@playwright/test";
import { test } from "./support/fixture.js";
import { createBuyerOrder } from "./support/storefront.js";

test("creates an order from the production storefront", async ({ page }) => {
  await createBuyerOrder(page);
});

test("goes from the home page to a one-cent order and leaves the cart untouched", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Agregar Chiapas · Jaltenango al carrito", exact: true }).click();
  await page.getByRole("button", { name: "Paga $0.01 real con CoDi", exact: true }).click();

  await expect(page).toHaveURL(/\/pedido\/[A-Za-z0-9_-]{22}$/);
  await expect(page.getByRole("row").filter({ hasText: "Prueba de cobro" })).toBeVisible();
  await expect(page.locator("tfoot td")).toHaveText("$0.01");
  await expect(page.locator('[data-slot="checkout"]')).toBeVisible();

  await page.goto("/carrito");
  await expect(page.locator(".cart-line")).toHaveCount(1);
  await expect(page.locator(".cart-total strong")).toHaveText("$185.00");
});
