import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { contractExamples, type ExampleName } from "../fixtures/contract-examples.js";
import { gets, ORDER_ID, posts, renderCheckout, settle } from "../fixtures/render-checkout.js";

const QR_NAME = "Código QR para pagar con CoDi";

async function showingQr() {
  const setup = renderCheckout(["status-pending"]);
  await settle();
  setup.double.respondWith("charge-qr");
  await setup.user.click(screen.getByRole("button", { name: "Pagar con QR" }));
  await settle();
  return setup;
}

describe("QR image", () => {
  it("shows the QR only from the store route", async () => {
    await showingQr();
    const image = screen.getByRole("img", { name: QR_NAME });
    expect(image.getAttribute("src")).toBe(`/api/pagaqr/orders/${ORDER_ID}/qr?r=1`);
    expect(image.hasAttribute("srcset")).toBe(false);
  });

  it.each((Object.keys(contractExamples) as ExampleName[]).filter((name) => name.startsWith("status-")))(
    "never uses inline image data while showing %s",
    async (example) => {
      renderCheckout([example]);
      await settle();
      for (const element of document.querySelectorAll("[src]")) {
        expect(element.getAttribute("src")).not.toMatch(/^\s*(data|blob):/i);
      }
    },
  );

  it("checks the status instead of charging again when the image fails", async () => {
    const { double } = await showingQr();
    double.respondWith("status-charge-issued-qr");
    fireEvent.error(screen.getByRole("img", { name: QR_NAME }));
    await settle();
    expect(screen.queryByRole("img", { name: QR_NAME })).toBeNull();
    expect(gets(double)).toHaveLength(2);
    expect(posts(double)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Generar otro cobro" })).toBeNull();
  });

  it("reloads the code with a new revision", async () => {
    const { double, user } = await showingQr();
    double.respondWith("status-charge-issued-qr");
    fireEvent.error(screen.getByRole("img", { name: QR_NAME }));
    await settle();
    await user.click(screen.getByRole("button", { name: "Recargar el código" }));
    expect(screen.getByRole("img", { name: QR_NAME }).getAttribute("src")).toBe(
      `/api/pagaqr/orders/${ORDER_ID}/qr?r=2`,
    );
    expect(posts(double)).toHaveLength(1);
  });

  it("shows the payment when the failed image was already paid", async () => {
    const { double } = await showingQr();
    double.respondWith("status-paid");
    fireEvent.error(screen.getByRole("img", { name: QR_NAME }));
    await settle();
    expect(screen.getByRole("heading", { name: "Pagado" })).toBeTruthy();
  });

  it("offers a new charge only when the server closed the old one", async () => {
    const { double } = await showingQr();
    double.respondWith("status-expired");
    fireEvent.error(screen.getByRole("img", { name: QR_NAME }));
    await settle();
    expect(screen.getByRole("button", { name: "Generar otro cobro" })).toBeTruthy();
    expect(posts(double)).toHaveLength(1);
  });

  it("ignores a late error from an image already replaced", async () => {
    const { double, user } = await showingQr();
    const first = screen.getByRole("img", { name: QR_NAME });
    double.respondWith("status-charge-issued-qr");
    fireEvent.error(first);
    await settle();
    await user.click(screen.getByRole("button", { name: "Recargar el código" }));
    const requestsBefore = double.requests.length;
    fireEvent.error(first);
    await settle();
    expect(screen.getByRole("img", { name: QR_NAME }).getAttribute("src")).toBe(
      `/api/pagaqr/orders/${ORDER_ID}/qr?r=2`,
    );
    expect(double.requests).toHaveLength(requestsBefore);
  });
});
