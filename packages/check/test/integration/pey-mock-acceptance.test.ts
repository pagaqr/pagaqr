import { expect, test } from "vitest";

test("a store creates and reconciles a QR payment with the mock", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const mock = await startPeyMock();
  const headers = { Authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    const created = await fetch(`${mock.baseUrl}/codi/qr`, {
      method: "POST",
      headers,
      body: JSON.stringify({ amount: 5, expiration: 360, bankAccountId: mock.bankAccountId }),
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect(await (await fetch(`${mock.baseUrl}/transaction/codi/qr/${id}`, { headers })).json()).toEqual({
      items: [],
      nextToken: null,
    });
    const { transactionId } = mock.pay(id);
    const transaction = await fetch(`${mock.baseUrl}/transaction/${transactionId}`, { headers });
    expect(await transaction.json()).toMatchObject({ id: transactionId, status: "PAID", payableId: id });
    const qr = await fetch(`${mock.baseUrl}/transaction/codi/qr/${id}`, { headers });
    const account = await fetch(`${mock.baseUrl}/transaction/bank-account/${mock.bankAccountId}`, {
      headers,
    });
    expect(await qr.json()).toMatchObject({ items: [{ id: transactionId }] });
    expect(await account.json()).toMatchObject({ items: [{ id: transactionId }] });
  } finally {
    await mock.close();
  }
});
