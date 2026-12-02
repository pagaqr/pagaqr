import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { expect, test } from "vitest";

const packageDir = fileURLToPath(new URL("../..", import.meta.url));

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
  expect(mock.webhookSecret).toMatch(/^whsec_/);
  await mock.close();
  await mock.close();
  await expect(fetch(mock.baseUrl)).rejects.toThrow();
});

test("builds the public import and hides internal modules", () => {
  const require = createRequire(import.meta.url);
  const compiled = spawnSync(
    process.execPath,
    [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.build.json"],
    {
      cwd: packageDir,
      encoding: "utf8",
    },
  );
  expect(compiled.status, compiled.error?.message ?? compiled.stdout + compiled.stderr).toBe(0);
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
});
