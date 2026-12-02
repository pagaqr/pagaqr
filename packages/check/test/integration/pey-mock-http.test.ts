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
  let now = 1_800_000_000_000;
  const mock = await startPeyMock({ clock: () => now });
  const headers = { Authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    const created = await fetch(`${mock.baseUrl}/codi/qr`, {
      method: "POST",
      headers,
      body: '{"amount":1,"expiration":0}',
    });
    expect(created.status).toBe(201);
    const { id, qrString, qrImage } = (await created.json()) as {
      id: string;
      qrString: string;
      qrImage: unknown;
    };
    expect(id).toMatch(/^[a-f0-9]{10}$/);
    expect(JSON.parse(qrString)).toHaveProperty("IDC", id);
    expect(qrImage).toBeNull();
    const qr = `/transaction/codi/qr/${id}`;
    const bank = `/transaction/bank-account/${mock.bankAccountId}`;
    expect(await (await fetch(mock.baseUrl + qr, { headers })).json()).toEqual({
      items: [],
      nextToken: null,
    });
    const other = await fetch(mock.baseUrl + "/codi/qr", {
      method: "POST",
      headers,
      body: '{"amount":1,"expiration":0}',
    });
    const { id: otherId } = (await other.json()) as { id: string };
    const ids: string[] = [];
    for (let index = 0; index < 81; index++) {
      now += 1000;
      ids.unshift(mock.pay(index < 60 ? otherId : id).transactionId);
    }
    expect(new Set(ids).size).toBe(81);
    for (const [path, size, expected] of [
      [qr, 20, ids.slice(0, 21)],
      [bank, 80, ids],
    ] as const) {
      const first = (await (await fetch(`${mock.baseUrl}${path}`, { headers })).json()) as {
        items: { id: string }[];
        nextToken: string;
      };
      expect(first.items.map((item) => item.id)).toEqual(expected.slice(0, size));
      expect(first.nextToken).toBeTruthy();
      const next = await fetch(`${mock.baseUrl}${path}?nextToken=${first.nextToken}`, { headers });
      const second = (await next.json()) as { items: { id: string }[]; nextToken: string | null };
      expect(second.items.map((item) => item.id)).toEqual(expected.slice(size));
      expect(second.nextToken).toBeNull();
      expect((await fetch(`${mock.baseUrl}${path}?nextToken=wrong`, { headers })).status).toBe(400);
    }
    expect(
      (await fetch(`${mock.baseUrl}${qr}`, { headers: { Authorization: "Bearer unrelated" } })).status,
    ).toBe(404);
  } finally {
    await mock.close();
  }
});

test("enforces the documented amount and QR expiration limits", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const mock = await startPeyMock();
  const headers = { authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    for (const [channel, amount, expiration, status] of [
      ["pn", 1_000_000, 360, 200],
      ["pn", 1_000_000.01, 360, 400],
      ["pn", 0, 360, 400],
      ["pn", 0.01, 360, 200],
      ["qr", 0, 0, 201],
      ["qr", 1, 359, 400],
      ["qr", 1, 360, 201],
    ] as const) {
      const response = await fetch(`${mock.baseUrl}/codi/${channel}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ amount, expiration, phoneNumber: "5511110000" }),
      });
      expect(response.status, `${channel}, amount ${amount}, expiration ${expiration}`).toBe(status);
      if (channel === "pn" && status === 200) {
        const { transactionId, codiId } = (await response.json()) as {
          transactionId: string;
          codiId: string;
        };
        expect(transactionId).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
        expect(codiId).toMatch(/^\d{20}$/);
      }
    }
    for (const input of [
      { phoneNumber: "123456789" },
      { numRef: "12345678" },
      { bankAccountId: "invalid" },
      { metadata: { nested: {} } },
      { metadata: { ["x".repeat(41)]: true } },
    ]) {
      expect(
        (
          await fetch(`${mock.baseUrl}/codi/pn`, {
            method: "POST",
            headers,
            body: JSON.stringify({ amount: 1, phoneNumber: "5511110000", ...input }),
          })
        ).status,
      ).toBe(400);
    }
  } finally {
    await mock.close();
  }
});

test("defaults a push to 360 seconds and lists only paid transactions", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  let now = 1_800_000_000_000;
  const mock = await startPeyMock({ clock: () => now });
  const headers = { authorization: "Bearer " + mock.apiKey, "content-type": "application/json" };
  const create = async () => {
    const result = await fetch(mock.baseUrl + "/codi/pn", {
      method: "POST",
      headers,
      body: JSON.stringify({ amount: 0.01, phoneNumber: "5511110000", bankAccountId: mock.bankAccountId }),
    });
    expect(result.status).toBe(200);
    return ((await result.json()) as { transactionId: string }).transactionId;
  };
  try {
    const paid = await create();
    const pending = await create();
    const qr = await fetch(mock.baseUrl + "/codi/qr", {
      method: "POST",
      headers,
      body: '{"amount":1,"expiration":0}',
    });
    expect(qr.status).toBe(201);
    const qrCharge = (await qr.json()) as { id: string };
    const qrPayment = mock.pay(qrCharge.id).transactionId;
    now += 359_999;
    mock.pay(paid);
    now += 1;
    expect(() => mock.pay(pending)).toThrow(/expired/);
    const detail: unknown = await (await fetch(mock.baseUrl + "/transaction/" + pending, { headers })).json();
    expect(detail).toMatchObject({ status: "PENDING" });
    expect(detail).not.toHaveProperty("apiKeyId");
    expect(detail).not.toHaveProperty("bankAccountId");
    const list = await fetch(mock.baseUrl + "/transaction/bank-account/" + mock.bankAccountId, { headers });
    expect(await list.json()).toEqual({
      items: [
        expect.objectContaining({ id: paid, status: "PAID", paymentMethod: "CODI" }),
        expect.objectContaining({ id: qrPayment, paymentMethod: "CODI" }),
      ],
      nextToken: null,
    });
  } finally {
    await mock.close();
  }
});
