import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { startPeyMock } from "../../src/pey-mock/index.js";
import { setTimeout as delay } from "node:timers/promises";

test("uses the supplied synthetic credentials and reports only the phone fingerprint", async () => {
  const credentials = {
    apiKey: "isolated-browser-key",
    apiKeyId: "01ARZ3NDEKTSV4RRFFQ69G5FAY",
    webhookSecret: "whsec_" + Buffer.alloc(32, 42).toString("base64"),
  };
  const phone = "5511110000";
  const mock = await startPeyMock({ credentials, fingerprintPushPhone: true });
  try {
    expect(mock).toMatchObject(credentials);
    const response = await fetch(`${mock.baseUrl}/codi/pn`, {
      method: "POST",
      headers: { authorization: `Bearer ${credentials.apiKey}` },
      body: `{"amount":1.00,"phoneNumber":"${phone}"}`,
    });
    await response.body?.cancel();
    expect(response.status).toBe(200);
    expect(mock.creations()).toMatchObject([
      { path: "/codi/pn", phoneFingerprint: createHash("sha256").update(phone).digest("hex") },
    ]);
    expect(JSON.stringify(mock.creations())).not.toContain(phone);
  } finally {
    await mock.close();
  }
});

test("closes a retained response without a client abort", async () => {
  const mock = await startPeyMock();
  const abort = new AbortController();
  try {
    mock.script("POST", "/codi/pn", [{ kind: "hold-after-create" }]);
    const response = fetch(`${mock.baseUrl}/codi/pn`, {
      method: "POST",
      headers: { authorization: `Bearer ${mock.apiKey}` },
      body: '{"amount":1,"phoneNumber":"5511110000"}',
      signal: abort.signal,
    }).then(
      () => "responded",
      () => "disconnected",
    );
    await mock.waitForCreation("/codi/pn");
    const closed = mock.close();
    expect(await Promise.race([response, delay(1000, "still open")])).toBe("disconnected");
    await closed;
    await expect(fetch(mock.baseUrl)).rejects.toThrow();
  } finally {
    abort.abort();
    await mock.close();
  }
});

test("keeps the created resource after the client times out", async () => {
  const mock = await startPeyMock();
  const headers = { authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  const controller = new AbortController();
  try {
    expect(typeof mock.script).toBe("function");
    mock.script("POST", "/codi/pn", [{ kind: "hold-after-create" }]);
    const created = mock.waitForCreation("/codi/pn");
    void created.catch(() => undefined);
    const request = fetch(`${mock.baseUrl}/codi/pn`, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: '{"amount":1.00,"phoneNumber":"5511110000"}',
    });
    const rejected = expect(request).rejects.toThrow();
    await mock.waitForRequest("POST", "/codi/pn");
    expect(mock.creations()).toHaveLength(1);
    const { id } = await created;
    controller.abort();
    await rejected;
    expect(mock.requests().filter((request) => request.method === "POST")).toHaveLength(1);
    expect((await fetch(`${mock.baseUrl}/transaction/${id}`, { headers })).status).toBe(200);
    expect(await (await fetch(`${mock.baseUrl}/transaction/${id}`, { headers })).json()).toMatchObject({
      status: "PENDING",
    });
  } finally {
    controller.abort();
    await mock.close();
  }
});

test("scripts are finite and independent by method and path", async () => {
  const mock = await startPeyMock();
  const headers = { authorization: `Bearer ${mock.apiKey}` };
  try {
    expect(typeof mock.script).toBe("function");
    const path = `/bank-account/${mock.bankAccountId}`;
    mock.script("GET", path, [
      { kind: "respond", status: 404 },
      { kind: "respond", status: 429, retryAfter: "3" },
      { kind: "respond", status: 429 },
      { kind: "respond", status: 500 },
      { kind: "respond", status: 503 },
      { kind: "raw-response", status: 200, body: "<not json>" },
    ]);
    expect((await fetch(`${mock.baseUrl}/transaction/not-found`, { headers })).status).toBe(404);
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(404);
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).headers.get("retry-after")).toBe("3");
    const withoutHint = await fetch(`${mock.baseUrl}${path}`, { headers });
    expect(withoutHint.status).toBe(429);
    expect(withoutHint.headers.get("retry-after")).toBeNull();
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(500);
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(503);
    expect(await (await fetch(`${mock.baseUrl}${path}`, { headers })).text()).toBe("<not json>");
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(200);
    expect(() => mock.script("GET", path, [{ kind: "hold-after-create" }])).toThrow();
  } finally {
    await mock.close();
  }
});

test("does not create a charge on early failure and delays list visibility independently", async () => {
  const mock = await startPeyMock();
  const headers = { authorization: "Bearer " + mock.apiKey };
  const create = () =>
    fetch(mock.baseUrl + "/codi/pn", {
      method: "POST",
      headers,
      body: '{"amount":1,"phoneNumber":"5511110000"}',
    });
  try {
    mock.script("POST", "/codi/pn", [{ kind: "respond", status: 500 }]);
    expect((await create()).status).toBe(500);
    expect(mock.creations()).toEqual([]);
    const { transactionId } = (await (await create()).json()) as { transactionId: string };
    mock.pay(transactionId);
    const detail = "/transaction/" + transactionId;
    mock.script("GET", detail, [{ kind: "respond", status: 200, body: { status: "PENDING" } }]);
    expect(await (await fetch(mock.baseUrl + detail, { headers })).json()).toEqual({ status: "PENDING" });
    const list = "/transaction/bank-account/" + mock.bankAccountId;
    mock.script("GET", list, [{ kind: "respond", status: 200, body: { items: [], nextToken: null } }]);
    expect(await (await fetch(mock.baseUrl + list, { headers })).json()).toEqual({
      items: [],
      nextToken: null,
    });
    expect(await (await fetch(mock.baseUrl + detail, { headers })).json()).toMatchObject({ status: "PAID" });
    expect(await (await fetch(mock.baseUrl + list, { headers })).json()).toMatchObject({
      items: [{ id: transactionId }],
    });
  } finally {
    await mock.close();
  }
});
