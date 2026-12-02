import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { verifyNotice } from "../../src/adapters/fetch/index.js";
import { parsePeyNotice } from "../../src/adapters/pey/index.js";

// The independent vector of Check's webhook tests, generated outside this codebase.
const SECRET = "whsec_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const BODY =
  '{ "type": "codi.qr.payment_received", "transactionId": "01ARZ3NDEKTSV4RRFFQ69G5FAV", "codiQrId": "abcd1234ef", "apiKeyId": "01ARZ3NDEKTSV4RRFFQ69G5FAW", "bankAccountId": "01ARZ3NDEKTSV4RRFFQ69G5FAX", "amount": 150.00, "concept": "Pedido de café", "numRef": "17", "datePaid": 1799999999, "metadata": {} }';
const HEADERS = {
  "webhook-id": "msg_pagaqr_fixture_qr_01",
  "webhook-timestamp": "1800000000",
  "webhook-signature": "v1,45mG+f8r6EW545zKe7p6B/VNGYvCUHweGCye6iyQBxo=",
};
const bytes = (text: string) => new TextEncoder().encode(text);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

test("verifies the signature over the raw bytes", () => {
  const verified = verifyNotice({ rawBody: bytes(BODY), headers: HEADERS, secrets: [SECRET] });
  expect(verified).toEqual({ ok: true, eventId: "msg_pagaqr_fixture_qr_01", body: BODY });
});

test("accepts a signature from any secret of the rotation list", () => {
  const old = "whsec_" + Buffer.alloc(32, 9).toString("base64");
  const verified = verifyNotice({ rawBody: bytes(BODY), headers: HEADERS, secrets: [old, SECRET] });
  expect(verified).toMatchObject({ ok: true });
});

test("reads the headers whatever their case", () => {
  const upper = Object.fromEntries(
    Object.entries(HEADERS).map(([k, v]) => [k.replace(/(^|-)w/g, (m) => m.toUpperCase()), v]),
  );
  expect(verifyNotice({ rawBody: bytes(BODY), headers: upper, secrets: [SECRET] })).toMatchObject({
    ok: true,
    eventId: "msg_pagaqr_fixture_qr_01",
  });
});

test("rejects a body with one byte changed", () => {
  const tampered = BODY.replace("150.00", "150.01");
  expect(verifyNotice({ rawBody: bytes(tampered), headers: HEADERS, secrets: [SECRET] })).toEqual({
    ok: false,
    status: 401,
  });
});

test("rejects a signature made with another secret", () => {
  const other = "whsec_" + Buffer.alloc(32, 7).toString("base64");
  expect(verifyNotice({ rawBody: bytes(BODY), headers: HEADERS, secrets: [other] })).toEqual({
    ok: false,
    status: 401,
  });
});

test("reads the pey notice with its exact amount literal and its charge", () => {
  expect(parsePeyNotice(BODY)).toEqual({
    transactionId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    chargeId: "abcd1234ef",
    apiKeyId: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
    bankAccountId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
    amount: "150.00",
  });
});
