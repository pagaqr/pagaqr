import { act, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PagaqrCheckout } from "../../src/index.js";
import { createContractDouble, type Reply } from "../fixtures/contract-double.js";
import type { ExampleName } from "../fixtures/contract-examples.js";
import { BASE_PROPS, gets, posts, renderCheckout, settle } from "../fixtures/render-checkout.js";

const heading = (name: string) => screen.queryByRole("heading", { name });
const payByQr = () => screen.getByRole("button", { name: "Pagar con QR" });

async function payingWith(reply: Reply, ...after: Reply[]) {
  const setup = renderCheckout(["status-pending"]);
  await settle();
  setup.double.respondWith(reply, ...after);
  await setup.user.click(payByQr());
  await settle();
  return setup;
}

describe("charge errors", () => {
  const retryable: [ExampleName, string][] = [
    ["charge-invalid-request", "No pudimos crear el cobro. Inténtalo de nuevo."],
    ["charge-forbidden", "No pudimos crear el cobro desde esta página. Recárgala e inténtalo de nuevo."],
    ["charge-method-not-allowed", "No pudimos crear el cobro. Inténtalo de nuevo."],
    ["charge-store-limit", "La tienda recibió demasiados intentos. Prueba en unos minutos."],
    [
      "charge-gateway-rejected",
      "No se creó ningún cobro. Si lo pediste al celular, revisa que tenga CoDi o paga con QR.",
    ],
    ["charge-charges-disabled", "El cobro no está disponible ahora."],
  ];

  it.each(retryable)("explains %s and lets the buyer choose again", async (example, message) => {
    const { double } = await payingWith(example);
    expect(screen.getByRole("status").textContent).toBe(message);
    expect(payByQr()).toBeTruthy();
    expect(posts(double)).toHaveLength(1);
    expect(gets(double)).toHaveLength(1);
  });

  describe("a charge pey refused, which the server then reads as expired", () => {
    const refused = "No se creó ningún cobro. Si lo pediste al celular, revisa que tenga CoDi o paga con QR.";

    it("keeps the explanation and the choice while the buyer decides", async () => {
      const { double, user } = await payingWith(
        "charge-gateway-rejected",
        ...Array<ExampleName>(4).fill("status-expired"),
      );
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      await user.type(screen.getByLabelText("Tu celular"), "55123");
      await settle(3_000);
      await settle(3_000);
      expect(gets(double)).toHaveLength(3);
      expect(heading("Este cobro ya no está activo")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe(refused);
      expect(screen.getByLabelText<HTMLInputElement>("Tu celular").value).toBe("55123");
      expect(payByQr()).toBeTruthy();
      expect(posts(double)).toHaveLength(1);
    });

    it("explains the refusal even when a read says expired before its answer", async () => {
      const { double, user } = renderCheckout(["status-pending"]);
      await settle();
      const held = double.hold();
      double.respondWith("status-expired");
      await user.click(payByQr());
      await settle(3_000);
      expect(heading("Este cobro ya no está activo")).toBeNull();
      held.resolve("charge-gateway-rejected");
      await settle();
      expect(screen.getByRole("status").textContent).toBe(refused);
      expect(payByQr()).toBeTruthy();
    });

    it("shows the payment if the order gets paid meanwhile", async () => {
      await payingWith("charge-gateway-rejected", "status-expired", "status-paid");
      await settle(3_000);
      await settle(3_000);
      expect(heading("Pagado")).toBeTruthy();
    });

    it("closes the next charge when that one expires", async () => {
      const { double, user } = await payingWith("charge-gateway-rejected", "status-expired");
      await settle(3_000);
      double.respondWith("charge-qr", "status-charge-issued-qr", "status-expired");
      await user.click(payByQr());
      await settle(3_000);
      await settle(3_000);
      expect(heading("Este cobro ya no está activo")).toBeTruthy();
      expect(posts(double)).toHaveLength(2);
    });
  });

  const final: [ExampleName, string][] = [
    ["charge-order-not-found", "No encontramos este pedido"],
    ["charge-invalid-total", "Este pedido no se puede cobrar"],
  ];

  it.each(final)("stops on %s without a pay button", async (example, title) => {
    const { double } = await payingWith(example);
    await settle(30_000);
    expect(heading(title)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
    expect(posts(double)).toHaveLength(1);
  });

  it.each([400, 403, 404, 405, 409, 418, 422, 429, 500, 502, 503])(
    "never repeats what the server sent with a %i",
    async (status) => {
      const leak = "SECRETO-DEL-SERVIDOR";
      const { double, user } = renderCheckout(["status-pending"]);
      await settle();
      double.respondWithRaw(() => Response.json({ error: leak, message: leak }, { status }));
      double.respondWith("status-pending");
      await user.click(payByQr());
      await settle();
      expect(document.body.innerHTML).not.toContain(leak);
    },
  );

  it.each<Reply>(["charge-uncertain", "charge-unavailable", "network-down", "invalid-json", "unknown-code"])(
    "treats %s as a charge that may exist",
    async (reply) => {
      const { double } = await payingWith(reply, "status-charge-uncertain", "status-paid");
      expect(heading("Estamos confirmando con tu banco")).toBeTruthy();
      expect(screen.getByRole("status").textContent).toBe(
        "Estamos confirmando con tu banco. No pagues de nuevo",
      );
      expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
      expect(gets(double)).toHaveLength(2);
      await settle(3_000);
      expect(heading("Pagado")).toBeTruthy();
      expect(posts(double)).toHaveLength(1);
    },
  );

  describe("a charge whose answer was lost", () => {
    const pendingReads = Array<ExampleName>(20).fill("status-pending");

    it("waits before offering a new charge after a lost answer", async () => {
      const { double } = await payingWith("network-down", ...pendingReads);
      await settle(14_900);
      expect(heading("Estamos confirmando con tu banco")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
      await settle(100);
      expect(payByQr()).toBeTruthy();
      expect(screen.getByRole("button", { name: "Recibir el cobro en mi celular" })).toBeTruthy();
      expect(screen.getByRole("status").textContent).toBe(
        "No se creó ningún cobro. Puedes intentarlo de nuevo.",
      );
      await settle(30_000);
      expect(posts(double)).toHaveLength(1);
    });

    it("counts the wait from the charge request, not from its lost answer", async () => {
      const { double, user } = renderCheckout(["status-pending"]);
      await settle();
      const held = double.hold();
      double.respondWith(...pendingReads);
      await user.click(payByQr());
      await settle(2_000);
      held.resolve("network-down");
      await settle(12_900);
      expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
      await settle(100);
      expect(payByQr()).toBeTruthy();
      expect(posts(double)).toHaveLength(1);
    });

    it("follows an attempt that shows up while it waits", async () => {
      const { double } = await payingWith(
        "network-down",
        "status-pending",
        "status-pending",
        ...Array<ExampleName>(10).fill("status-charge-issued-qr"),
      );
      await settle(3_000);
      await settle(3_000);
      expect(screen.getByRole("img", { name: "Código QR para pagar con CoDi" })).toBeTruthy();
      await settle(30_000);
      expect(posts(double)).toHaveLength(1);
    });

    it("shows the payment when the first read says paid", async () => {
      const onPaid = vi.fn();
      const { double, user } = renderCheckout(["status-pending"], { onPaid });
      await settle();
      double.respondWith("network-down", "status-paid");
      await user.click(payByQr());
      await settle(30_000);
      expect(heading("Pagado")).toBeTruthy();
      expect(onPaid).toHaveBeenCalledTimes(1);
      expect(posts(double)).toHaveLength(1);
    });

    it("stops reading after a lost answer once the order is not found", async () => {
      const { double } = await payingWith("network-down", "status-order-not-found", ...pendingReads);
      await settle(30_000);
      expect(heading("No encontramos este pedido")).toBeTruthy();
      expect(gets(double)).toHaveLength(2);
    });

    it("keeps the end-of-wait read for when the tab shows", async () => {
      const showTab = (hidden: boolean) => {
        Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
        act(() => {
          document.dispatchEvent(new Event("visibilitychange"));
        });
      };
      const { double } = await payingWith("network-down", ...pendingReads);
      try {
        showTab(true);
        const before = gets(double).length;
        await settle(30_000);
        expect(gets(double)).toHaveLength(before);
        showTab(false);
        await settle();
        expect(gets(double)).toHaveLength(before + 1);
        expect(payByQr()).toBeTruthy();
        expect(screen.getByRole("status").textContent).toBe(
          "No se creó ningún cobro. Puedes intentarlo de nuevo.",
        );
      } finally {
        Object.defineProperty(document, "hidden", { configurable: true, value: false });
      }
    });
  });

  it("follows the live charge instead of creating another", async () => {
    const double = createContractDouble();
    double.respondWith("status-pending", "status-pending");
    const user = userEvent.setup({ delay: null });
    render(
      <>
        <PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />
        <PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} />
      </>,
    );
    await settle();
    const winner = double.hold();
    const loser = double.hold();
    const [first] = screen.getAllByRole("button", { name: "Pagar con QR" });
    const [, secondPush] = screen.getAllByRole("button", { name: "Recibir el cobro en mi celular" });
    await user.click(first!);
    await user.click(secondPush!);
    await user.type(screen.getByLabelText("Tu celular"), "5512345678");
    await user.click(screen.getByRole("button", { name: "Enviar el cobro" }));
    double.respondWith("status-pending-qr", "status-charge-issued-qr", "status-charge-issued-qr");
    loser.resolve("charge-active-attempt");
    await settle();
    winner.resolve("charge-qr");
    await settle();
    await settle(3_000);
    expect(screen.getAllByRole("img", { name: "Código QR para pagar con CoDi" })).toHaveLength(2);
    expect(posts(double)).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "Revisa la app de tu banco" })).toBeNull();
  });

  it("shows the payment after order_already_paid", async () => {
    const { double } = await payingWith("charge-order-already-paid", "status-paid");
    expect(gets(double)).toHaveLength(2);
    expect(heading("Pagado")).toBeTruthy();
  });

  it.each<ExampleName>(["status-paid", "status-cancelled"])(
    "follows the server after order_cancelled (%s)",
    async (status) => {
      const { double } = await payingWith("charge-order-cancelled", status);
      expect(gets(double)).toHaveLength(2);
      expect(heading(status === "status-paid" ? "Pagado" : "Este pedido cambió")).toBeTruthy();
    },
  );

  it("asks to review the total when the order changed", async () => {
    const { double } = await payingWith("charge-order-changed");
    await settle(30_000);
    expect(screen.getByRole("status").textContent).toBe("Tu pedido cambió. Revisa el total antes de pagar");
    expect(screen.getByRole("button", { name: "Recargar la página" })).toBeTruthy();
    expect(posts(double)).toHaveLength(1);
  });

  it("keeps the order-changed view when a scheduled read still says pending", async () => {
    const { double } = await payingWith("charge-order-changed", "status-pending", "status-pending");
    await settle(3_000);
    expect(gets(double)).toHaveLength(2);
    expect(heading("Tu pedido cambió")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
  });

  it("keeps the paid view when the charge answer arrives after it", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    const held = double.hold();
    double.respondWith("status-paid");
    await user.click(payByQr());
    await settle(3_000);
    expect(heading("Pagado")).toBeTruthy();
    held.resolve("charge-qr");
    await settle(30_000);
    expect(heading("Pagado")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Código QR para pagar con CoDi" })).toBeNull();
  });

  it("sends every request of a payment same-origin, without credentials of other sites, redirects or cache", async () => {
    const { double } = await payingWith("charge-qr", "status-charge-issued-qr", "status-paid");
    await settle(3_000);
    await settle(3_000);
    expect(heading("Pagado")).toBeTruthy();
    expect(double.requests.length).toBeGreaterThanOrEqual(3);
    for (const request of double.requests) {
      expect(request.init).toMatchObject({
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
      });
    }
  });

  it("sends a single charge for a double click", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    const held = double.hold();
    const button = payByQr();
    await user.dblClick(button);
    expect(posts(double)).toHaveLength(1);
    held.resolve("charge-qr");
    await settle();
    expect(posts(double)).toHaveLength(1);
  });

  it("marks the pay button busy until the answer", async () => {
    const { double, user } = renderCheckout(["status-pending"]);
    await settle();
    const held = double.hold();
    await user.click(payByQr());
    const busy = screen.getByRole("button", { name: "Creando tu cobro" });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    held.resolve("charge-qr");
    await settle();
    expect(screen.queryByRole("button", { name: "Creando tu cobro" })).toBeNull();
  });

  describe("a new charge after expiry", () => {
    async function expired() {
      const setup = renderCheckout(["status-expired"]);
      await settle();
      return setup;
    }

    it("reads first and shows the payment if it arrived", async () => {
      const { double, user } = await expired();
      double.respondWith("status-paid");
      await user.click(screen.getByRole("button", { name: "Generar otro cobro" }));
      await settle();
      expect(heading("Pagado")).toBeTruthy();
      expect(posts(double)).toHaveLength(0);
    });

    it.each<[string, ExampleName]>([
      ["after the server still says expired", "status-expired"],
      ["when the order changed and reads pending", "status-pending"],
    ])("lets the buyer choose again %s", async (_case, answer) => {
      const { double, user } = await expired();
      double.respondWith(answer);
      await user.click(screen.getByRole("button", { name: "Generar otro cobro" }));
      await settle();
      expect(gets(double)).toHaveLength(2);
      expect(posts(double)).toHaveLength(0);
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      expect(screen.getByLabelText<HTMLInputElement>("Tu celular").value).toBe("");
      double.respondWith("charge-qr");
      await user.click(payByQr());
      await settle();
      expect(posts(double)).toHaveLength(1);
    });

    it("keeps the choice open while the buyer types a phone", async () => {
      const { double, user } = await expired();
      double.respondWith(...Array<ExampleName>(4).fill("status-expired"));
      await user.click(screen.getByRole("button", { name: "Generar otro cobro" }));
      await settle();
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      await user.type(screen.getByLabelText("Tu celular"), "55123");
      await settle(3_000);
      await settle(3_000);
      expect(heading("Este cobro ya no está activo")).toBeNull();
      expect(screen.getByLabelText<HTMLInputElement>("Tu celular").value).toBe("55123");
      expect(posts(double)).toHaveLength(0);
    });

    it("stays expired and reads nothing until the buyer asks", async () => {
      const { double } = await expired();
      await settle(30_000);
      expect(gets(double)).toHaveLength(1);
      expect(heading("Este cobro ya no está activo")).toBeTruthy();
    });

    it("keeps an expiry that comes without the buyer asking", async () => {
      const { double, user } = await expired();
      double.respondWith("status-pending");
      await user.click(screen.getByRole("button", { name: "Generar otro cobro" }));
      await settle();
      double.respondWith("charge-qr", "status-expired");
      await user.click(payByQr());
      await settle(3_000);
      expect(heading("Este cobro ya no está activo")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
      expect(posts(double)).toHaveLength(1);
    });
  });

  describe("too many charges to one phone", () => {
    it("offers QR only while the order is still open", async () => {
      const { double } = await payingWith("charge-push-limit", "status-pending");
      expect(gets(double)).toHaveLength(2);
      expect(screen.getByRole("status").textContent).toBe(
        "Demasiados intentos a ese celular. Prueba en unos minutos.",
      );
      expect(payByQr()).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Recibir el cobro en mi celular" })).toBeNull();
    });

    it("follows an attempt that already exists", async () => {
      await payingWith("charge-push-limit", "status-charge-issued-push");
      expect(heading("Revisa la app de tu banco")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
    });
  });
});
