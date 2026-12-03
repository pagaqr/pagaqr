import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PagaqrCheckout } from "../../src/index.js";
import { createContractDouble } from "../fixtures/contract-double.js";
import type { ExampleName } from "../fixtures/contract-examples.js";
import { BASE_PROPS, renderCheckout, settle } from "../fixtures/render-checkout.js";

const heading = (name: string) => screen.queryByRole("heading", { name });

describe("payment summary", () => {
  it("says who the buyer pays and how much", async () => {
    renderCheckout(["status-pending"]);
    await settle();
    expect(screen.getByText("Pagarás a:").nextElementSibling?.textContent).toBe("Café Origen S.A. de C.V.");
    expect(screen.getByText("$299.50")).toBeTruthy();
  });

  it("formats thousands without floating point", async () => {
    renderCheckout(["status-pending"], { totalCentavos: 123450 });
    await settle();
    expect(screen.getByText("$1,234.50")).toBeTruthy();
  });

  it("writes centavos below ten with a leading zero", async () => {
    renderCheckout(["status-pending"], { totalCentavos: 123405 });
    await settle();
    expect(screen.getByText("$1,234.05")).toBeTruthy();
  });

  it.each([
    ["an empty merchant", { merchantName: "" }],
    ["a blank merchant", { merchantName: "   " }],
    ["a zero total", { totalCentavos: 0 }],
    ["a negative total", { totalCentavos: -1 }],
    ["a fractional total", { totalCentavos: 1.5 }],
    ["an unsafe total", { totalCentavos: 2 ** 53 }],
    ["a zero version", { orderVersion: 0 }],
    ["a fractional version", { orderVersion: 1.5 }],
    ["a remote base path", { basePath: "https://otro.mx/api" }],
  ])("refuses to offer payment with %s", async (_, props) => {
    const double = createContractDouble();
    render(<PagaqrCheckout {...BASE_PROPS} {...props} fetch={double.fetch} />);
    await settle(10_000);
    expect(heading("El pago no está disponible")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(double.requests).toEqual([]);
  });

  it("counts down to the expiry the server returned", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    double.respondWithRaw(() =>
      Response.json({ kind: "qr", expiresAt: new Date(Date.now() + 270_000).toISOString() }, { status: 201 }),
    );
    double.respondWith(...Array<ExampleName>(20).fill("status-charge-issued-qr"));
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle();
    expect(screen.getByText("Vence en 4:30")).toBeTruthy();
    await settle(30_000);
    expect(screen.getByText("Vence en 4:00")).toBeTruthy();
  });

  it.each<[ExampleName, string]>([
    ["status-charge-issued-qr", "Escanea el código con la app de tu banco"],
    ["status-charge-issued-push", "Revisa la app de tu banco"],
  ])("picks up %s after a reload without a countdown or the phone", async (example, title) => {
    renderCheckout([example]);
    await settle();
    expect(heading(title)).toBeTruthy();
    expect(screen.queryByText(/Vence en/)).toBeNull();
    expect(screen.queryByLabelText("Tu celular")).toBeNull();
    if (example === "status-charge-issued-qr") {
      expect(screen.getByRole("img", { name: "Código QR para pagar con CoDi" })).toBeTruthy();
    }
  });

  it("picks up a paid order", async () => {
    renderCheckout(["status-paid"]);
    await settle();
    expect(heading("Pagado")).toBeTruthy();
  });

  it("takes the channel from the server, not from browser storage", async () => {
    const reads = vi.spyOn(Storage.prototype, "getItem");
    const writes = vi.spyOn(Storage.prototype, "setItem");
    renderCheckout(["status-charge-issued-push"]);
    await settle();
    expect(heading("Revisa la app de tu banco")).toBeTruthy();
    sessionStorage.setItem("pagaqr-channel", "qr");
    writes.mockClear();
    renderCheckout(["status-charge-issued-push"]);
    await settle();
    expect(screen.getAllByRole("heading", { name: "Revisa la app de tu banco" })).toHaveLength(2);
    expect(screen.queryByRole("img")).toBeNull();
    expect(reads).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
  });

  it("keeps the chosen channel out of browser storage while paying", async () => {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    double.respondWith("charge-qr", "status-charge-issued-qr");
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle(3_000);
    expect(heading("Escanea el código con la app de tu banco")).toBeTruthy();
    expect(writes).not.toHaveBeenCalled();
  });
});
