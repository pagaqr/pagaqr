import { expect, test } from "vitest";

test("lists only the payments of the authenticated account", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const mock = await startPeyMock();
  const headers = { Authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  const other = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
  try {
    mock.prepareAccount(other);
    for (const bankAccountId of [mock.bankAccountId, other]) {
      const qr = await fetch(`${mock.baseUrl}/codi/qr`, {
        method: "POST",
        headers,
        body: JSON.stringify({ amount: 1, expiration: 360, bankAccountId }),
      });
      const body = (await qr.json()) as { id: string };
      mock.pay(body.id);
    }
    const result = await fetch(`${mock.baseUrl}/transaction/bank-account/${mock.bankAccountId}`, { headers });
    expect(result.status).toBe(200);
    expect(((await result.json()) as { items: unknown[] }).items).toHaveLength(1);
  } finally {
    await mock.close();
  }
});

test("enforces the push expiration boundary", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const mock = await startPeyMock();
  const headers = { Authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    for (const [expiration, status] of [
      [359, 400],
      [360, 200],
      [undefined, 200],
    ] as const) {
      const result = await fetch(`${mock.baseUrl}/codi/pn`, {
        method: "POST",
        headers,
        body: JSON.stringify({ amount: 0.01, phoneNumber: "5511110000", expiration }),
      });
      expect(result.status).toBe(status);
      if (status === 200) {
        const { transactionId } = (await result.json()) as { transactionId: string };
        expect(mock.pay(transactionId).transactionId).toBe(transactionId);
      }
    }
  } finally {
    await mock.close();
  }
});

test("separates the root amount from metadata and rejects explicit null expiration", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const mock = await startPeyMock();
  const headers = { Authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    const response = await fetch(`${mock.baseUrl}/codi/pn`, {
      method: "POST",
      headers,
      body: '{"amount":0.01,"phoneNumber":"5511110000","metadata":{"amount":5.25}}',
    });
    const { transactionId } = (await response.json()) as { transactionId: string };
    expect(mock.requests().at(-1)?.amountLiteral).toBe("0.01");
    expect(
      await (await fetch(`${mock.baseUrl}/transaction/${transactionId}`, { headers })).json(),
    ).toMatchObject({ amount: 0.01, status: "PENDING" });
    const bad = await fetch(`${mock.baseUrl}/codi/pn`, {
      method: "POST",
      headers,
      body: '{"amount":0.01,"phoneNumber":"5511110000","expiration":null}',
    });
    expect(bad.status).toBe(400);
  } finally {
    await mock.close();
  }
});

test("pages QR and account transactions with independent opaque cursors", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const mock = await startPeyMock({ clock: () => 1_800_000_000_000 });
  const headers = { Authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    const created = await fetch(`${mock.baseUrl}/codi/qr`, {
      method: "POST",
      headers,
      body: '{"amount":1,"expiration":0}',
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const ids = Array.from({ length: 81 }, () => mock.pay(id).transactionId).reverse();
    const qr = `/transaction/codi/qr/${id}`;
    const bank = `/transaction/bank-account/${mock.bankAccountId}`;
    for (const [path, size] of [
      [qr, 20],
      [bank, 80],
    ] as const) {
      const first = (await (await fetch(`${mock.baseUrl}${path}`, { headers })).json()) as {
        items: { id: string }[];
        nextToken: string;
      };
      expect(first.items.map((item) => item.id)).toEqual(ids.slice(0, size));
      expect(first.nextToken).toBeTruthy();
      const next = await fetch(`${mock.baseUrl}${path}?nextToken=${first.nextToken}`, { headers });
      const second = (await next.json()) as { items: { id: string }[]; nextToken: string | null };
      expect(second.items.map((item) => item.id)).toEqual(ids.slice(size, size * 2));
      if (size === 80) expect(second.nextToken).toBeNull();
      expect((await fetch(`${mock.baseUrl}${path}?nextToken=wrong`, { headers })).status).toBe(400);
    }
    expect(
      (await fetch(`${mock.baseUrl}${qr}`, { headers: { Authorization: "Bearer unrelated" } })).status,
    ).toBe(404);
  } finally {
    await mock.close();
  }
});
