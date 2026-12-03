import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PagaqrCheckout } from "../../src/index.js";
import { createContractDouble } from "../fixtures/contract-double.js";
import type { ExampleName } from "../fixtures/contract-examples.js";
import { BASE_PROPS, gets, renderCheckout, settle } from "../fixtures/render-checkout.js";

const heading = (name: string) => screen.queryByRole("heading", { name });

describe("status polling", () => {
  const views: [ExampleName, string][] = [
    ["status-pending", "¿Cómo quieres pagar?"],
    ["status-pending-qr", "Estamos preparando tu cobro"],
    ["status-charge-issued-qr", "Escanea el código con la app de tu banco"],
    ["status-charge-issued-push", "Revisa la app de tu banco"],
    ["status-charge-uncertain", "Estamos confirmando con tu banco"],
    ["status-paid", "Pagado"],
    ["status-fulfillment-queued", "Pagado"],
    ["status-expired", "Este cobro ya no está activo"],
    ["status-cancelled", "Este pedido cambió"],
  ];

  it.each(views)("shows the view the server reports for %s", async (example, title) => {
    renderCheckout([example]);
    await settle();
    expect(heading(title)).toBeTruthy();
  });

  it("falls back to a safe view on a state it does not know", async () => {
    const double = createContractDouble();
    double.respondWithRaw(() => Response.json({ state: "refunded" }));
    render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />);
    await settle();
    expect(heading("Estamos revisando tu pago")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reads once on mount and then every interval, one read at a time", async () => {
    const replies = Array<ExampleName>(10).fill("status-charge-issued-qr");
    const { double } = renderCheckout(replies);
    await settle();
    expect(gets(double)).toHaveLength(1);
    await settle(9_000);
    expect(gets(double)).toHaveLength(4);
  });

  it("never has two reads in flight", async () => {
    const double = createContractDouble();
    const first = double.hold();
    render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />);
    await settle(9_000);
    expect(gets(double)).toHaveLength(1);
    double.respondWith("status-charge-issued-qr");
    first.resolve("status-charge-issued-qr");
    await settle(3_000);
    expect(gets(double)).toHaveLength(2);
  });

  it("gives up on a hung read after ten seconds and counts it as a failure", async () => {
    const double = createContractDouble();
    double.hold();
    double.respondWith("status-charge-issued-qr");
    render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />);
    await settle(9_999);
    expect(gets(double)).toHaveLength(1);
    await settle(1);
    await settle(5_999);
    expect(gets(double)).toHaveLength(1);
    await settle(1);
    expect(gets(double)).toHaveLength(2);
  });

  it.each<ExampleName>(["status-paid", "status-fulfillment-queued", "status-expired", "status-cancelled"])(
    "stops polling once the order is paid or closed (%s)",
    async (example) => {
      const { double } = renderCheckout(["status-charge-issued-qr", example]);
      await settle(3_000);
      expect(gets(double)).toHaveLength(2);
      await settle(30_000);
      expect(gets(double)).toHaveLength(2);
    },
  );

  it("stops polling once the order is paid", async () => {
    const { double } = renderCheckout(["status-charge-issued-qr", "status-paid", "status-paid"]);
    await settle(3_000);
    await settle(30_000);
    expect(gets(double)).toHaveLength(2);
  });

  it("reports the payment exactly once", async () => {
    const onPaid = vi.fn();
    renderCheckout(["status-paid"], { onPaid });
    await settle(30_000);
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("reports the payment once even if the server says it twice", async () => {
    const onPaid = vi.fn();
    const double = createContractDouble();
    double.respondWith("status-paid", "status-paid");
    render(
      <StrictMode>
        <PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} onPaid={onPaid} />
      </StrictMode>,
    );
    await settle(30_000);
    expect(heading("Pagado")).toBeTruthy();
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("drops a read in flight when it unmounts", async () => {
    const double = createContractDouble();
    const held = double.hold();
    const view = render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />);
    await settle();
    const signal = double.requests[0]?.init.signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
    held.resolve("status-paid");
    await settle(30_000);
    expect(gets(double)).toHaveLength(1);
  });

  it("drops a read in flight when the order changes", async () => {
    const double = createContractDouble();
    const held = double.hold();
    double.respondWith("status-charge-issued-push");
    const view = render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />);
    await settle();
    view.rerender(<PagaqrCheckout {...BASE_PROPS} orderId="ZyXwVuTsRqPoNmLkJiHgFe" fetch={double.fetch} />);
    await settle();
    held.resolve("status-paid");
    await settle();
    expect(heading("Pagado")).toBeNull();
    expect(heading("Revisa la app de tu banco")).toBeTruthy();
    expect(double.requests[1]?.url).toBe("/api/pagaqr/orders/ZyXwVuTsRqPoNmLkJiHgFe/status");
  });

  it("never declares the charge expired on its own clock", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    double.respondWith("charge-qr", ...Array<ExampleName>(200).fill("status-charge-issued-qr"));
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle(5 * 60_000);
    expect(heading("Confirmando con tu banco")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/venci/i);
  });

  it("waits longer after each failure and goes back to the interval after a good read", async () => {
    const { double } = renderCheckout([
      "status-unavailable",
      "network-down",
      "status-unavailable",
      "status-unavailable",
      "status-charge-issued-qr",
      "status-charge-issued-qr",
    ]);
    await settle();
    const after = async (ms: number, total: number) => {
      await settle(ms - 1);
      expect(gets(double)).toHaveLength(total - 1);
      await settle(1);
      expect(gets(double)).toHaveLength(total);
    };
    await after(6_000, 2);
    await after(12_000, 3);
    await after(15_000, 4);
    await after(15_000, 5);
    await after(3_000, 6);
  });

  it("warns once after five failures in a row and keeps reading", async () => {
    const { double } = renderCheckout(Array<ExampleName>(8).fill("status-unavailable"));
    const region = () => screen.getByRole("status").textContent;
    await settle(6_000 + 12_000 + 15_000);
    expect(region()).not.toContain("problemas");
    await settle(15_000);
    expect(gets(double)).toHaveLength(5);
    expect(region()).toBe("Estamos teniendo problemas para confirmar. No pagues de nuevo.");
    await settle(15_000);
    expect(gets(double)).toHaveLength(6);
    expect(screen.getAllByText(/problemas para confirmar/)).toHaveLength(1);
  });

  it("follows the newest read when answers arrive out of order", async () => {
    const double = createContractDouble();
    // A fetch that ignores aborts, so an older answer can still arrive after a newer one.
    const stubborn: typeof fetch = (input, init) => double.fetch(input, { ...init, signal: null });
    double.respondWith("status-charge-issued-qr");
    const older = double.hold();
    const newer = double.hold();
    render(<PagaqrCheckout {...BASE_PROPS} fetch={stubborn} />);
    await settle(3_000);
    fireEvent.error(screen.getByRole("img", { name: "Código QR para pagar con CoDi" }));
    await settle();
    expect(gets(double)).toHaveLength(3);
    newer.resolve("status-charge-issued-push");
    await settle();
    older.resolve("status-paid");
    await settle();
    expect(heading("Revisa la app de tu banco")).toBeTruthy();
    expect(heading("Pagado")).toBeNull();
  });

  it("pauses while the tab is hidden and reads right away when it shows again", async () => {
    const { double } = renderCheckout(Array<ExampleName>(5).fill("status-charge-issued-qr"));
    await settle();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle(30_000);
    expect(gets(double)).toHaveLength(1);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle();
    expect(gets(double)).toHaveLength(2);
  });

  it.each<[ExampleName | "forbidden", string]>([
    ["status-order-not-found", "No encontramos este pedido"],
    ["forbidden", "No pudimos mostrar este pago"],
  ])("stops on %s", async (example, title) => {
    const double = createContractDouble();
    if (example === "forbidden")
      double.respondWithRaw(() => Response.json({ error: "forbidden" }, { status: 403 }));
    else double.respondWith(example);
    render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />);
    await settle(30_000);
    expect(heading(title)).toBeTruthy();
    expect(gets(double)).toHaveLength(1);
  });

  it("keeps at most one live read under Strict Mode", async () => {
    const double = createContractDouble();
    double.respondWith(...Array<ExampleName>(10).fill("status-charge-issued-qr"));
    render(
      <StrictMode>
        <PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />
      </StrictMode>,
    );
    await settle();
    const live = gets(double).filter((request) => !request.init.signal?.aborted);
    expect(live.length).toBeLessThanOrEqual(1);
    const before = gets(double).length;
    await settle(3_000);
    expect(gets(double).length - before).toBe(1);
  });
});
