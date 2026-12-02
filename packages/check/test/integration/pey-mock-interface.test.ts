import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import { buildCheck } from "../support/check-build.js";

test("isolates transactions between mock instances", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const first = await startPeyMock();
  const second = await startPeyMock();
  const headers = { Authorization: `Bearer ${first.apiKey}`, "content-type": "application/json" };
  try {
    expect(second.apiKey).toBe(first.apiKey);
    const seen = first.waitForRequest("POST", "/codi/pn");
    const response = await fetch(`${first.baseUrl}/codi/pn`, {
      method: "POST",
      headers,
      body: '{"amount":1.00,"phoneNumber":"5511110000"}',
    });
    const { transactionId } = (await response.json()) as { transactionId: string };
    expect(await seen).toEqual({ method: "POST", path: "/codi/pn", amountLiteral: "1.00" });
    first.pay(transactionId);
    expect((await fetch(`${first.baseUrl}/transaction/${transactionId}`, { headers })).status).toBe(200);
    expect((await fetch(`${second.baseUrl}/transaction/${transactionId}`, { headers })).status).toBe(404);
    expect(second.requests()).toEqual([{ method: "GET", path: `/transaction/${transactionId}` }]);
  } finally {
    await first.close();
    await second.close();
  }
});

test("closes twice and refuses an unapproved receiver", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  await expect(startPeyMock({ webhookUrl: "https://example.invalid/hook" })).rejects.toThrow(/receiver/i);
  const mock = await startPeyMock();
  expect(new URL(mock.baseUrl).hostname).toBe("127.0.0.1");
  expect(Number(new URL(mock.baseUrl).port)).toBeGreaterThan(0);
  expect(mock.webhookSecret).toMatch(/^whsec_/);
  const waiting = expect(mock.waitForRequest("GET", "/never")).rejects.toThrow(/closed/);
  await mock.close();
  await waiting;
  await mock.close();
  await expect(fetch(mock.baseUrl)).rejects.toThrow();
});

test("builds the public import and hides internal modules", () => {
  const packageDir = buildCheck();
  const consumer = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
    import { PEY_MOCK_CONTRACT_VERSION, startPeyMock } from '@pagaqr/check/pey-mock';
    const mock = await startPeyMock();
    await mock.close();
    console.log(PEY_MOCK_CONTRACT_VERSION);
    try { await import('@pagaqr/check/pey-mock/model'); }
    catch (error) { console.log(error.code); }
  `,
    ],
    { cwd: packageDir, encoding: "utf8" },
  );
  expect(consumer.status, consumer.error?.message ?? consumer.stderr).toBe(0);
  expect(consumer.stdout.trim().split(/\r?\n/)).toEqual(["0.1.0", "ERR_PACKAGE_PATH_NOT_EXPORTED"]);
}, 15_000);

test("keeps account registration local and enforces the explicit receiver policy", async () => {
  const { startPeyMock } = await import("../../src/pey-mock/index.js");
  const receiver = "http://127.0.0.1:12345/webhooks";
  const policy = (target: URL) => target.href === receiver;
  await expect(
    startPeyMock({ webhookUrl: receiver + "/other", allowWebhookReceiver: policy }),
  ).rejects.toThrow(/receiver/i);
  await expect(
    startPeyMock({
      webhookUrl: "http://user:synthetic@127.0.0.1/receiver",
      allowWebhookReceiver: () => true,
    }),
  ).rejects.toThrow(/receiver/i);
  const mock = await startPeyMock({
    webhookUrl: receiver,
    allowWebhookReceiver: policy,
    clock: () => 1_800_000_000_000,
  });
  const other = await startPeyMock();
  try {
    expect(mock.apiKeyId).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(mock.bankAccountId).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(typeof mock.apiKey).toBe("string");
    const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
    mock.prepareAccount(id);
    const path = "/bank-account/" + id;
    const headers = { authorization: "Bearer " + mock.apiKey };
    expect(await (await fetch(mock.baseUrl + path, { headers })).json()).toMatchObject({
      id,
      codiStatus: "ACTIVE",
    });
    expect((await fetch(other.baseUrl + path, { headers })).status).toBe(404);
    await expect(other.deliverWebhook("absent")).rejects.toThrow(/receiver is not configured/);
  } finally {
    await mock.close();
    await other.close();
  }
});
