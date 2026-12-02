import { expect, test } from "vitest";
import { startPeyMock } from "../../src/pey-mock/index.js";

test("keeps an uncertain charge and delivers independent payment evidence", async () => {
  const mock = await startPeyMock();
  const controller = new AbortController();
  const headers = { authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" };
  try {
    expect(typeof mock.script).toBe("function");
    mock.script("POST", "/codi/pn", [{ kind: "hold-after-create" }]);
    const created = mock.waitForCreation("/codi/pn");
    const response = fetch(`${mock.baseUrl}/codi/pn`, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: '{"amount":1.00,"phoneNumber":"5511110000"}',
    });
    const aborted = expect(response).rejects.toThrow();
    const { id } = await created;
    controller.abort();
    await aborted;
    expect(mock.pay(id).transactionId).toBe(id);
    const verified = await fetch(`${mock.baseUrl}/transaction/${id}`, { headers });
    expect(await verified.text()).toContain('"amount":1.00');
    const envelope = await mock.prepareWebhook(id);
    expect(envelope.headers["webhook-signature"]).toMatch(/^v1,/);
    expect(envelope.body).toContain(id);
  } finally {
    controller.abort();
    await mock.close();
  }
});
