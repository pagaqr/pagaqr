import { expect, test } from "@playwright/test";

test("creates an order from the production storefront", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Elige tu café" })).toBeVisible();
  const product = "Chiapas · Jaltenango";
  const add = page.getByRole("button", { name: `Agregar ${product} al carrito`, exact: true });
  await add.click();
  await expect(page.getByRole("status").filter({ hasText: "Agregado al carrito" })).toBeVisible();

  await page.getByRole("link", { name: "Ir al carrito", exact: true }).click();
  await expect(page.getByText(product, { exact: true })).toBeVisible();
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/store/orders" && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Crear pedido", exact: true }).click();
  expect((await created).status()).toBe(201);
  await expect(page).toHaveURL(/\/pedido\/[A-Za-z0-9_-]{22}$/);
  await expect(page.getByRole("heading", { name: "Tu pedido" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: product })).toBeVisible();
  await expect(page.getByText("Origen Café S.A. de C.V. (navegador)", { exact: true })).toBeVisible();
});
