import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { compilePeyOpenApi, loadPinnedPeyOpenApi, PEY_OPERATIONS } from "../../src/contracts/pey-openapi.js";
import { startPeyMock } from "../../src/pey-mock/index.js";

function sampleDocument(): Buffer {
  const content = { "application/json": { schema: { $ref: "#/components/schemas/TestAmount" } } };
  return Buffer.from(
    JSON.stringify({
      openapi: "3.1.1",
      info: { version: "2026-10-20" },
      components: {
        schemas: {
          TestAmount: { type: "object", required: ["amount"], properties: { amount: { type: "number" } } },
        },
      },
      paths: Object.fromEntries(
        PEY_OPERATIONS.map(({ method, path }) => [
          path,
          {
            [method]: {
              ...(method === "post" ? { requestBody: { content } } : {}),
              responses: { "200": { content } },
            },
          },
        ]),
      ),
    }),
  );
}

test("pins bytes and resolves local references by operation and status", () => {
  const bytes = sampleDocument();
  const sha = createHash("sha256").update(bytes).digest("hex");
  const contract = compilePeyOpenApi(bytes, sha);
  expect(contract.responses).toHaveLength(6);
  expect(contract.validateResponse("GET", "/transaction/{id}", 200, '{"amount":150.00}')).toEqual({
    ok: true,
    raw: '{"amount":150.00}',
  });
  expect(contract.validateRequest("POST", "/codi/pn", '{"amount":0.0100000000000000001}')).toEqual({
    ok: true,
    raw: '{"amount":0.0100000000000000001}',
  });
  expect(() => compilePeyOpenApi(Buffer.concat([bytes, Buffer.from(" ")]), sha)).toThrow(/SHA-256/);
  const wrongRevision = Buffer.from(bytes.toString().replace("2026-10-20", "2026-10-21"));
  expect(() =>
    compilePeyOpenApi(wrongRevision, createHash("sha256").update(wrongRevision).digest("hex")),
  ).toThrow(/revision/);
});

test("rejects a string where pey sends a numeric amount", () => {
  const contract = loadPinnedPeyOpenApi();
  expect(
    contract.validateRequest("POST", "/codi/pn", '{"amount":"1.00","phoneNumber":"5511110000"}'),
  ).toMatchObject({ ok: false });
  expect(
    contract.validateRequest("POST", "/codi/pn", '{"amount":1.00,"phoneNumber":"5511110000"}'),
  ).toMatchObject({ ok: true });
  expect(contract.validateResponse("GET", "/transaction/{id}", 418, "{}")).toMatchObject({ ok: false });
});

test("validates the six simulated operations against the pinned provider document", async () => {
  const contract = loadPinnedPeyOpenApi();
  const mock = await startPeyMock();
  const headers = { authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    expect(contract.revision).toBe("2026-10-20");
    expect(contract.responses).toHaveLength(32);
    for (const [path, text, status] of [
      ["/codi/qr", '{"amount":150.00,"expiration":360}', 201],
      ["/codi/pn", '{"amount":1.00,"phoneNumber":"5511110000"}', 200],
    ] as const) {
      const response = await fetch(`${mock.baseUrl}${path}`, { method: "POST", headers, body: text });
      expect(response.status).toBe(status);
      expect(contract.validateRequest("POST", path, text)).toEqual({ ok: true, raw: text });
      const raw = await response.text();
      expect(contract.validateResponse("POST", path, status, raw)).toEqual({ ok: true, raw });
    }
    const [qr, push] = mock.creations();
    if (!qr || !push) throw new Error("Expected both synthetic charges");
    const { transactionId } = mock.pay(qr.id);
    mock.pay(push.id);
    for (const [template, id] of [
      ["/bank-account/{id}", mock.bankAccountId],
      ["/transaction/{id}", transactionId],
      ["/transaction/codi/qr/{id}", qr.id],
      ["/transaction/bank-account/{id}", mock.bankAccountId],
    ] as const) {
      const response = await fetch(`${mock.baseUrl}${template.replace("{id}", id)}`, { headers });
      const raw = await response.text();
      expect(response.status).toBe(200);
      expect(contract.validateResponse("GET", template, 200, raw)).toEqual({ ok: true, raw });
    }
  } finally {
    await mock.close();
  }
});

test("applies the documented QR expiration rule beyond the transport schema", async () => {
  const body = '{"amount":1,"expiration":359}';
  expect(loadPinnedPeyOpenApi().validateRequest("POST", "/codi/qr", body)).toEqual({ ok: true, raw: body });
  const mock = await startPeyMock();
  try {
    const response = await fetch(mock.baseUrl + "/codi/qr", {
      method: "POST",
      headers: { authorization: "Bearer " + mock.apiKey, "content-type": "application/json" },
      body,
    });
    expect(response.status).toBe(400);
  } finally {
    await mock.close();
  }
});
