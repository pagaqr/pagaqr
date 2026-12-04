import { centavosSinValidar } from "../../src/index.js";
import { expect, test, vi } from "vitest";
import { createPeyGateway } from "../../src/adapters/pey/index.js";

const payment = { amount: centavosSinValidar(150), reference: "fixture-reference", expiresInSeconds: 600 };
const options = {
  baseUrl: "https://provider.example.test",
  bankAccountId: "fixture-account",
  apiKey: "synthetic-api-key",
};

test("refuses redirect following for both queries and charge creation", async () => {
  const observed: (RequestInit["redirect"] | undefined)[] = [];
  const fixture: typeof fetch = (_input, init) => {
    observed.push(init?.redirect);
    return Promise.resolve(new Response(null, { status: 302 }));
  };
  const gateway = createPeyGateway({ ...options, fetch: fixture });
  expect(await gateway.getBankAccount(options.bankAccountId)).toBeUndefined();
  expect(await gateway.createQrCharge(payment)).toEqual({ kind: "uncertain" });
  expect(observed).toEqual(["error", "error"]);
});

test("bounds successful replies before interpreting their JSON", async () => {
  const reply = (json: string, status: number, padding: number) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(json));
          controller.enqueue(new Uint8Array(padding).fill(32));
          controller.close();
        },
      }),
      { status },
    );
  const account = JSON.stringify({ clabe: "000000000000000000", codiStatus: "ACTIVE" });
  const charge = JSON.stringify({ id: "charge-fixture", qrString: "synthetic-payload" });
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(reply(account, 200, 200))
    .mockResolvedValueOnce(reply(account, 200, 524_288))
    .mockResolvedValueOnce(reply(charge, 201, 524_288));
  const gateway = createPeyGateway({ ...options, fetch: request });
  expect(await gateway.getBankAccount(options.bankAccountId)).toMatchObject({ active: true });
  expect(await gateway.getBankAccount(options.bankAccountId)).toBeUndefined();
  expect(await gateway.createQrCharge(payment)).toEqual({ kind: "uncertain" });
});

test("keeps malformed successful creation replies uncertain for QR and push", async () => {
  for (const body of [null, false, 1, "fixture", [], { id: 123, qrString: "fixture" }]) {
    const request: typeof fetch = (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const status = url.endsWith("/codi/qr") ? 201 : 200;
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    };
    const gateway = createPeyGateway({ ...options, fetch: request });
    await expect(gateway.createQrCharge(payment)).resolves.toEqual({ kind: "uncertain" });
    await expect(gateway.createPushCharge({ ...payment, phone: "5512345678" })).resolves.toEqual({
      kind: "uncertain",
    });
  }
});
