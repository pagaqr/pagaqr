import { expect, test } from "vitest";
import { startPeyMock } from "../../src/pey-mock/index.js";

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
    controller.abort();
    await rejected;
    expect(mock.requests().filter((request) => request.method === "POST")).toHaveLength(1);
    expect(mock.creations()).toHaveLength(1);
    const { id } = await created;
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
      { kind: "respond", status: 503 },
      { kind: "raw-response", status: 200, body: "<not json>" },
    ]);
    expect((await fetch(`${mock.baseUrl}/transaction/not-found`, { headers })).status).toBe(404);
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(404);
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).headers.get("retry-after")).toBe("3");
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(503);
    expect(await (await fetch(`${mock.baseUrl}${path}`, { headers })).text()).toBe("<not json>");
    expect((await fetch(`${mock.baseUrl}${path}`, { headers })).status).toBe(200);
    expect(() => mock.script("GET", path, [{ kind: "hold-after-create" }])).toThrow();
  } finally {
    await mock.close();
  }
});
