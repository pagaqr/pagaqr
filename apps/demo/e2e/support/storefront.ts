import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { MERCHANT } from "./environment.js";

export async function createBuyerOrder(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Elige tu café" })).toBeVisible();
  const product = "Chiapas · Jaltenango";
  await page.getByRole("button", { name: `Agregar ${product} al carrito`, exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Agregado al carrito" })).toBeVisible();

  await page.getByRole("link", { name: "Ir al carrito", exact: true }).click();
  await expect(page.getByText(product, { exact: true })).toBeVisible();
  const estimated = await page.locator(".cart-total strong").innerText();
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/store/orders" && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Crear pedido", exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  await expect(page).toHaveURL(/\/pedido\/[A-Za-z0-9_-]{22}$/);
  await expect(page.getByRole("heading", { name: "Tu pedido" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: product })).toBeVisible();
  const checkout = page.locator('[data-slot="checkout"]');
  await expect(checkout.getByText(MERCHANT, { exact: true })).toBeVisible();
  const path = new URL(page.url()).pathname;
  const id = path.slice("/pedido/".length);
  const total = await page.locator("tfoot td").innerText();
  expect(total, "order total agrees with the cart").toBe(estimated);
  return { id, version: 1, total, checkout, path };
}
