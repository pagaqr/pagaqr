import { screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import type { Reply } from "../fixtures/contract-double.js";
import { contractExamples, type ExampleName } from "../fixtures/contract-examples.js";
import { renderCheckout, settle } from "../fixtures/render-checkout.js";

const examples = Object.keys(contractExamples) as ExampleName[];

/** axe schedules its own work on timers, so it runs on the real clock. */
async function violations(container: Element): Promise<string[]> {
  vi.useRealTimers();
  const result = await axe.run(container);
  return result.violations.map(
    (violation) => `${violation.id}: ${violation.nodes.map((n) => n.html).join(" | ")}`,
  );
}

describe("accessibility", () => {
  it("names every control by role", async () => {
    const { user } = renderCheckout(["status-pending"]);
    await settle();
    expect(screen.getByRole("button", { name: "Pagar con QR" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
    expect(screen.getByRole("textbox", { name: "Tu celular" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar el cobro" })).toBeTruthy();
    for (const button of screen.getAllByRole("button")) {
      expect(button.textContent?.trim() || button.getAttribute("aria-label")).toBeTruthy();
    }
  });

  it("moves focus to the new view after the buyer acts", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    double.respondWith("charge-qr");
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Escanea el código con la app de tu banco" }),
    );
  });

  it("leaves focus alone on a background update", async () => {
    const { user } = renderCheckout(["status-charge-issued-qr", "status-charge-issued-qr"]);
    await settle();
    await user.tab();
    const focused = document.activeElement;
    await settle(3_000);
    expect(document.activeElement).toBe(focused);
  });

  it("leaves focus outside the checkout alone when the view changes in the background", async () => {
    const outside = document.body.appendChild(document.createElement("button"));
    outside.textContent = "Fuera del pago";
    try {
      renderCheckout(["status-charge-issued-qr", "status-paid"]);
      await settle();
      outside.focus();
      await settle(3_000);
      expect(screen.getByRole("heading", { name: "Pagado" })).toBeTruthy();
      expect(document.activeElement).toBe(outside);
    } finally {
      outside.remove();
    }
  });

  it("announces each step once in a single status region", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    const changes: string[] = [];
    new MutationObserver(() => changes.push(region.textContent ?? "")).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    double.respondWithRaw(() =>
      Response.json({ kind: "qr", expiresAt: new Date(Date.now() + 62_000).toISOString() }, { status: 201 }),
    );
    double.respondWith(...Array<ExampleName>(30).fill("status-charge-issued-qr"));
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle();
    await settle(1_000);
    await settle(1_000);
    await settle(1_000);
    await settle(1_000);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(changes.filter((text) => text === "Te queda un minuto para pagar")).toHaveLength(1);
    expect(changes.filter((text) => text === "Esperando tu pago")).toHaveLength(1);
  });

  const states: Reply[] = examples.filter((name) => name.startsWith("status-"));
  it.each(states)("has no axe violations showing %s", async (example) => {
    const { container } = renderCheckout([example]);
    await settle();
    expect(await violations(container)).toEqual([]);
  });

  const charges = examples.filter((name) => name.startsWith("charge-"));
  it.each(charges)("has no axe violations after %s", async (example) => {
    const { container, double, user } = renderCheckout(["status-pending"]);
    await settle();
    double.respondWith(example, "status-pending");
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle();
    expect(await violations(container)).toEqual([]);
  });
});
