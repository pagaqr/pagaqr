import { randomBytes, scryptSync } from "node:crypto";
import { centavosSinValidar } from "../../src/index.js";
import { expect, test, vi } from "vitest";
import { createPeyGateway } from "../../src/adapters/pey/index.js";

vi.mock("node:crypto", async (original) => {
  const crypto = await original<typeof import("node:crypto")>();
  return { ...crypto, scryptSync: vi.fn(crypto.scryptSync) };
});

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

test("compares the startup credential using per-gateway scrypt derivation", () => {
  const credential = randomBytes(24).toString("base64url");
  const derive = vi.mocked(scryptSync);
  derive.mockClear();
  const first = createPeyGateway({ ...options, apiKey: credential });
  const second = createPeyGateway({ ...options, apiKey: credential });

  expect(first.isCredential(credential)).toBe(true);
  expect(first.isCredential(credential + "x")).toBe(false);
  expect(second.isCredential(credential)).toBe(true);
  expect(second.isCredential("")).toBe(false);

  const salts = derive.mock.calls.map(([, salt]) => salt);
  expect(salts).toHaveLength(5);
  const firstSalt = salts[0];
  const secondSalt = salts[3];
  expect(firstSalt).toBeInstanceOf(Buffer);
  expect(secondSalt).toBeInstanceOf(Buffer);
  expect(firstSalt).toHaveLength(16);
  expect(secondSalt).toHaveLength(16);
  expect(salts.slice(0, 3)).toEqual([firstSalt, firstSalt, firstSalt]);
  expect(salts.slice(3)).toEqual([secondSalt, secondSalt]);
  expect(firstSalt).not.toEqual(secondSalt);
  expect(derive.mock.calls.map(([, , length]) => length)).toEqual([32, 32, 32, 32, 32]);
});
