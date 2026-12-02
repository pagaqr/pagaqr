import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { Webhook } from "standardwebhooks";
import { startPeyMock } from "../../src/pey-mock/index.js";

test("keeps the webhook identifier when retrying delivery", async () => {
  let clock = Date.now();
  const attempts: {
    id: string | string[] | undefined;
    timestamp: string | string[] | undefined;
    signature: string | string[] | undefined;
    body: string;
  }[] = [];
  const receiver = createServer((req, res) => {
    req.setEncoding("utf8");
    let body = "";
    req.on("data", (part: string) => {
      body += part;
    });
    req.on("end", () => {
      attempts.push({
        id: req.headers["webhook-id"],
        timestamp: req.headers["webhook-timestamp"],
        signature: req.headers["webhook-signature"],
        body,
      });
      res.writeHead(attempts.length === 1 ? 503 : 204).end();
    });
  });
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve));
  const { port } = receiver.address() as AddressInfo;
  const mock = await startPeyMock({ clock: () => clock, webhookUrl: `http://127.0.0.1:${port}` });
  try {
    const response = await fetch(`${mock.baseUrl}/codi/qr`, {
      method: "POST",
      headers: { authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" },
      body: '{"amount":150.00,"expiration":360}',
    });
    const { id } = (await response.json()) as { id: string };
    const { transactionId } = mock.pay(id);
    const envelope = await mock.prepareWebhook(transactionId);
    expect(attempts).toHaveLength(0);
    expect((await mock.deliverWebhook(transactionId)).status).toBe(503);
    expect(attempts[0]).toMatchObject({
      body: envelope.body,
      signature: envelope.headers["webhook-signature"],
    });
    expect(
      await (
        await fetch(`${mock.baseUrl}/transaction/${transactionId}`, {
          headers: { authorization: `Bearer ${mock.apiKey}` },
        })
      ).json(),
    ).toMatchObject({ status: "PAID" });
    clock += 2000;
    expect((await mock.deliverWebhook(transactionId)).status).toBe(204);
    const [initial, retry] = attempts;
    expect(initial?.id).toBeDefined();
    expect(retry?.id).toBe(initial?.id);
    expect(retry?.timestamp).not.toBe(initial?.timestamp);
    expect(retry?.signature).not.toBe(initial?.signature);
    expect(retry?.body).toBe(initial?.body);
    const another = await mock.prepareWebhook(mock.pay(id).transactionId);
    expect(another.headers["webhook-id"]).not.toBe(initial?.id);
    expect(JSON.parse(another.body)).toMatchObject({ codiQrId: id });
    expect(JSON.parse(another.body)).not.toHaveProperty("transactionId", transactionId);
    expect(attempts).toHaveLength(2);
    expect(another.body).toContain('"amount":150.00');
    expect(() =>
      new Webhook(mock.webhookSecret).verify(another.body, another.headers, { jsonParse: false }),
    ).not.toThrow();
  } finally {
    await mock.close();
    await new Promise<void>((resolve) => {
      receiver.close(() => resolve());
      receiver.closeAllConnections();
    });
  }
});

test("matches the independent byte vector and enforces the replay window", () => {
  const secret = "whsec_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
  const body = Buffer.from(
    '{ "type": "codi.qr.payment_received", "transactionId": "01ARZ3NDEKTSV4RRFFQ69G5FAV", "codiQrId": "abcd1234ef", "apiKeyId": "01ARZ3NDEKTSV4RRFFQ69G5FAW", "bankAccountId": "01ARZ3NDEKTSV4RRFFQ69G5FAX", "amount": 150.00, "concept": "Pedido de café", "numRef": "17", "datePaid": 1799999999, "metadata": {} }',
  );
  const headers = {
    "webhook-id": "msg_pagaqr_fixture_qr_01",
    "webhook-timestamp": "1800000000",
    "webhook-signature": "v1,45mG+f8r6EW545zKe7p6B/VNGYvCUHweGCye6iyQBxo=",
  };
  expect(createHash("sha256").update(body).digest("hex")).toBe(
    "192c264fb4bb3c31e3297300290e4f064a4297cc7c88b64b9f8ed09d108c9727",
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  const webhook = new Webhook(secret);
  try {
    for (const offset of [-300, 0, 300]) {
      vi.setSystemTime(1_800_000_000_000 + offset * 1000);
      expect(webhook.verify(body, headers, { jsonParse: false })).toBeUndefined();
    }
    for (const offset of [-301, 301]) {
      vi.setSystemTime(1_800_000_000_000 + offset * 1000);
      expect(() => webhook.verify(body, headers, { jsonParse: false })).toThrow();
    }
    vi.setSystemTime(1_800_000_000_000);
    expect(() =>
      webhook.verify(Buffer.concat([body, Buffer.from(" ")]), headers, { jsonParse: false }),
    ).toThrow();
    expect(() =>
      webhook.verify(body, { ...headers, "webhook-signature": "" }, { jsonParse: false }),
    ).toThrow();
  } finally {
    vi.useRealTimers();
  }
});

test("signs the synthetic push payload with its own event type", async () => {
  const mock = await startPeyMock({ clock: () => Date.now() });
  try {
    const response = await fetch(mock.baseUrl + "/codi/pn", {
      method: "POST",
      headers: { authorization: "Bearer " + mock.apiKey },
      body: '{"amount":0.07,"phoneNumber":"5511110000"}',
    });
    const { transactionId } = (await response.json()) as { transactionId: string };
    mock.pay(transactionId);
    const envelope = await mock.prepareWebhook(transactionId);
    expect(envelope.headers["webhook-id"]).toBeTruthy();
    expect(envelope.headers["webhook-timestamp"]).toMatch(/^\d+$/);
    expect(envelope.headers["webhook-signature"]).toMatch(/^v1,/);
    expect(envelope.body).toContain('"amount":0.07');
    expect(new Webhook(mock.webhookSecret).verify(envelope.body, envelope.headers)).toMatchObject({
      type: "codi.pn.payment_received",
      transactionId,
      bankAccountId: mock.bankAccountId,
    });
    expect(JSON.parse(envelope.body)).not.toHaveProperty("codiQrId");
  } finally {
    await mock.close();
  }
});
