import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CANARY, ORDER_ID, posts, renderCheckout, settle } from "../fixtures/render-checkout.js";

const QR_BODY = { orderId: ORDER_ID, orderVersion: 3, channel: "qr" };
const PUSH_BODY = { orderId: ORDER_ID, orderVersion: 3, channel: "push", phone: CANARY };

async function choosing() {
  const setup = renderCheckout(["status-pending"]);
  await settle();
  return setup;
}

describe("channel choice", () => {
  it("offers to pay by QR or by a charge sent to the phone", async () => {
    await choosing();
    expect(screen.getByRole("button", { name: "Pagar con QR" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recibir el cobro en mi celular" })).toBeTruthy();
  });

  it("asks for nothing but the order to pay by QR", async () => {
    const { double, user } = await choosing();
    double.respondWith("charge-qr");
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle();
    expect(posts(double).map((request) => request.body)).toEqual([QR_BODY]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("never sends the phone for a QR payment", async () => {
    const { double, user } = await choosing();
    await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
    await user.type(screen.getByLabelText("Tu celular"), CANARY);
    double.respondWith("charge-qr");
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    await settle();
    expect(posts(double).map((request) => request.body)).toEqual([QR_BODY]);
    expect(screen.queryByLabelText("Tu celular")).toBeNull();
    expect(document.body.innerHTML).not.toContain(CANARY);
  });

  it("explains what the phone is for before it can be sent", async () => {
    const { user } = await choosing();
    await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
    const notice = screen.getByText("Usamos tu celular solo para enviarte este cobro por CoDi");
    const submit = screen.getByRole("button", { name: "Enviar el cobro" });
    expect(notice.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["5512345678", "55 1234 5678", "55-1234-5678"])(
    "sends a ten-digit phone typed as %s",
    async (typed) => {
      const { double, user } = await choosing();
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      await user.type(screen.getByLabelText("Tu celular"), typed);
      double.respondWith("charge-push-sent");
      await user.click(screen.getByRole("button", { name: "Enviar el cobro" }));
      await settle();
      expect(posts(double).map((request) => request.body)).toEqual([PUSH_BODY]);
    },
  );

  it.each(["551234567", "55123456789", "+525512345678", "55123abc78", "55.1234.5678", ""])(
    "refuses %j as a phone without sending anything",
    async (typed) => {
      const { double, user } = await choosing();
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      if (typed) await user.type(screen.getByLabelText("Tu celular"), typed);
      await user.click(screen.getByRole("button", { name: "Enviar el cobro" }));
      await settle();
      expect(posts(double)).toEqual([]);
      const field = screen.getByLabelText("Tu celular");
      const described = (field.getAttribute("aria-describedby") ?? "").split(" ");
      const error = screen.getByText("Escribe los 10 dígitos de tu celular, sin +52.");
      expect(described).toContain(error.id);
    },
  );

  it("takes the phone as a one-time numeric entry", async () => {
    const { user } = await choosing();
    await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
    const field = screen.getByLabelText("Tu celular");
    expect(field.getAttribute("type")).toBe("tel");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("autocomplete")).toBe("off");
  });

  describe("the phone does not stay anywhere", () => {
    const outcomes = {
      "a sent charge": (double: ReturnType<typeof renderCheckout>["double"]) =>
        double.respondWith("charge-push-sent"),
      "an error that echoes it": (double: ReturnType<typeof renderCheckout>["double"]) =>
        double.respondWithRaw(() =>
          Response.json(
            { error: "invalid_request", phone: CANARY, detail: `bad ${CANARY}` },
            { status: 400 },
          ),
        ),
      "a dropped network": (double: ReturnType<typeof renderCheckout>["double"]) =>
        double.respondWith("network-down"),
    };

    it.each(Object.keys(outcomes) as (keyof typeof outcomes)[])("after %s", async (outcome) => {
      const logged = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(() => undefined),
      );
      const { double, user } = await choosing();
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      await user.type(screen.getByLabelText("Tu celular"), CANARY);
      outcomes[outcome](double);
      double.respondWith("status-pending");
      await user.click(screen.getByRole("button", { name: "Enviar el cobro" }));
      await settle();

      expect(document.body.innerHTML).not.toContain(CANARY);
      expect(window.location.href).not.toContain(CANARY);
      for (const storage of [localStorage, sessionStorage]) {
        for (let index = 0; index < storage.length; index++) {
          const key = storage.key(index) ?? "";
          expect(`${key}=${storage.getItem(key)}`).not.toContain(CANARY);
        }
      }
      for (const spy of logged) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(CANARY);
        spy.mockRestore();
      }
      const bodies = double.requests.map((request) => JSON.stringify(request.body ?? null));
      expect(bodies.filter((body) => body.includes(CANARY))).toEqual([JSON.stringify(PUSH_BODY)]);
    });

    it("asks for the phone again on a second charge", async () => {
      const { double, user } = await choosing();
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      await user.type(screen.getByLabelText("Tu celular"), CANARY);
      double.respondWith("charge-gateway-rejected");
      await user.click(screen.getByRole("button", { name: "Enviar el cobro" }));
      await settle();
      await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
      expect(screen.getByLabelText<HTMLInputElement>("Tu celular").value).toBe("");
    });
  });

  it("keeps preparing while an early status read still says pending", async () => {
    const { double, user } = await choosing();
    const charge = double.hold();
    await user.click(screen.getByRole("button", { name: "Pagar con QR" }));
    double.respondWith("status-pending");
    await settle(3_000);
    expect(screen.getByRole("heading", { name: "Estamos preparando tu cobro" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pagar con QR" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Recibir el cobro en mi celular" })).toBeNull();
    expect(posts(double)).toHaveLength(1);
    charge.resolve("charge-qr");
    await settle();
    expect(screen.getByRole("img", { name: "Código QR para pagar con CoDi" })).toBeTruthy();
    expect(posts(double)).toHaveLength(1);
  });
});

it("shows the store privacy notice before accepting a phone number", async () => {
  const { user } = renderCheckout(["status-pending"], {
    phonePrivacyNotice: {
      summary: "Usamos el celular para notificar el cobro por CoDi",
      href: "/privacidad",
      version: "checkout-2026-12",
    },
  });
  await settle();
  const initialLink = screen.getByRole("link", { name: "Aviso de privacidad integral" });
  await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
  const field = screen.getByRole("textbox", { name: /tu celular/i });
  const link = screen.getByRole("link", { name: "Aviso de privacidad integral" });
  expect(link).toBe(initialLink);
  const notice = link.closest("p");
  expect(link.getAttribute("href")).toBe("/privacidad");
  expect(notice?.getAttribute("data-privacy-notice-version")).toBe("checkout-2026-12");
  expect(notice?.textContent).toContain("Usamos el celular para notificar el cobro por CoDi");
  expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(notice?.id);
  expect(notice && Boolean(notice.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
    true,
  );
});

it("keeps the QR option and never links a foreign privacy URL", async () => {
  const { user } = renderCheckout(["status-pending"], {
    phonePrivacyNotice: { summary: "Aviso", href: "//foreign.example.test", version: "v1" },
  });
  await settle();
  await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
  expect(screen.queryByRole("link", { name: "Aviso de privacidad integral" })).toBeNull();
  expect(screen.getByRole("button", { name: "Pagar con QR" })).toBeTruthy();
});

it("requires a separate confirmation before sending the phone and keeps QR available", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  fetch.mockResolvedValueOnce(Response.json({ state: "pending" }));
  const { user } = renderCheckout([], {
    fetch,
    phonePrivacyNotice: {
      href: "/privacidad",
      summary: "Solo para enviarte este cobro.",
      version: "test-notice-v2",
      requireConsent: true,
    } as NonNullable<NonNullable<Parameters<typeof renderCheckout>[1]>["phonePrivacyNotice"]>,
  });
  await settle();
  await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
  expect(screen.getByRole("button", { name: "Pagar con QR" })).toBeTruthy();
  const consent = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "Autorizo usar mi celular para enviar este cobro",
  });
  expect(consent.checked).toBe(false);
  await user.type(screen.getByLabelText("Tu celular"), CANARY);
  const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Enviar el cobro" });
  await user.click(submit);
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  await user.click(consent);
  fetch.mockResolvedValueOnce(
    Response.json({ kind: "push_sent", expiresAt: "2026-12-08T18:05:00.000Z" }, { status: 202 }),
  );
  await user.click(submit);
  const actual = fetch.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(actual).toHaveLength(1);
  expect(new Headers(actual[0]?.[1]?.headers).get("x-pagaqr-privacy-notice")).toBe("test-notice-v2");
  expect(actual[0]?.[1]?.body).toBe(JSON.stringify(PUSH_BODY));
});

it("requires a new affirmation when the notice changes while the phone form is open", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json({ state: "pending" }));
  const { PagaqrCheckout } = await import("../../src/index.js");
  const { BASE_PROPS } = await import("../fixtures/render-checkout.js");
  const initialNotice = {
    href: "/privacidad",
    summary: "First notice.",
    version: "one",
    requireConsent: true,
  };
  const { user, rerender } = renderCheckout([], { fetch, phonePrivacyNotice: initialNotice });
  await settle();
  await user.click(screen.getByRole("button", { name: "Recibir el cobro en mi celular" }));
  await user.type(screen.getByLabelText("Tu celular"), CANARY);
  const check = () =>
    screen.getByRole<HTMLInputElement>("checkbox", {
      name: "Autorizo usar mi celular para enviar este cobro",
    });
  await user.click(check());
  expect(check().checked).toBe(true);
  rerender(
    <PagaqrCheckout
      {...BASE_PROPS}
      fetch={fetch}
      phonePrivacyNotice={{
        ...initialNotice,
        summary: "Updated notice.",
        version: "two",
      }}
    />,
  );
  expect(check().checked).toBe(false);
  await user.click(screen.getByRole("button", { name: "Enviar el cobro" }));
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
});
