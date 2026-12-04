import { Webhook } from "standardwebhooks";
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

/** Signs a body with the fixture secret at `offsetSeconds` from the fake clock. */
function signed(body: string, offsetSeconds = 0) {
  const id = "msg_pagaqr_signed";
  const at = new Date(1_800_000_000_000 + offsetSeconds * 1000);
  return {
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(at.getTime() / 1000)),
    "webhook-signature": new Webhook(SECRET).sign(id, at, body),
  };
}

test("refuses a body over 64 KiB before verifying", () => {
  const limit = "x".repeat(65_536);
  expect(verifyNotice({ rawBody: bytes(limit), headers: signed(limit), secrets: [SECRET] })).toMatchObject({
    ok: true,
  });
  const over = "x".repeat(65_537);
  expect(verifyNotice({ rawBody: bytes(over), headers: signed(over), secrets: [SECRET] })).toEqual({
    ok: false,
    status: 413,
  });
});

test("rejects a signature outside the five-minute tolerance", () => {
  for (const offset of [-301, 301]) {
    expect(verifyNotice({ rawBody: bytes(BODY), headers: signed(BODY, offset), secrets: [SECRET] })).toEqual({
      ok: false,
      status: 401,
    });
  }
  expect(
    verifyNotice({ rawBody: bytes(BODY), headers: signed(BODY, -299), secrets: [SECRET] }),
  ).toMatchObject({
    ok: true,
  });
});

test("rejects incomplete headers", () => {
  for (const missing of ["webhook-id", "webhook-timestamp", "webhook-signature"] as const) {
    const headers: Record<string, string> = { ...HEADERS };
    delete headers[missing];
    expect(verifyNotice({ rawBody: bytes(BODY), headers, secrets: [SECRET] })).toEqual({
      ok: false,
      status: 401,
    });
  }
});

test("reads a push notice with the transaction as its charge", () => {
  const push = BODY.replace(
    '"type": "codi.qr.payment_received"',
    '"type": "codi.pn.payment_received"',
  ).replace(' "codiQrId": "abcd1234ef",', "");
  expect(parsePeyNotice(push)).toMatchObject({ chargeId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", amount: "150.00" });
});

test("gives no notice for a body that is not a complete pey notice", () => {
  expect(parsePeyNotice("not json")).toBeUndefined();
  expect(parsePeyNotice(BODY.replace(' "amount": 150.00,', ""))).toBeUndefined();
  expect(parsePeyNotice("[1, 2]")).toBeUndefined();
});

test("gives no notice for a type pey does not document", () => {
  expect(parsePeyNotice(BODY.replace("codi.qr.payment_received", "codi.qr.refund_issued"))).toBeUndefined();
  expect(parsePeyNotice(BODY.replace(' "type": "codi.qr.payment_received",', ""))).toBeUndefined();
});

test("gives no notice for a QR payment without its QR", () => {
  expect(parsePeyNotice(BODY.replace(' "codiQrId": "abcd1234ef",', ""))).toBeUndefined();
});

test("accepts the new signing secret and rejects the retired one after the overlap", () => {
  const next = "whsec_" + Buffer.alloc(32, 36).toString("base64");
  const receivedAt = new Date(1_800_000_000_000);
  const body = bytes(BODY);
  const newHeaders = {
    ...HEADERS,
    "webhook-signature": new Webhook(next).sign(HEADERS["webhook-id"], receivedAt, BODY),
  };
  expect(verifyNotice({ rawBody: body, headers: HEADERS, secrets: [SECRET, next] }).ok).toBe(true);
  expect(verifyNotice({ rawBody: body, headers: newHeaders, secrets: [SECRET, next] }).ok).toBe(true);
  expect(verifyNotice({ rawBody: body, headers: HEADERS, secrets: [next] })).toEqual({
    ok: false,
    status: 401,
  });
  expect(verifyNotice({ rawBody: body, headers: newHeaders, secrets: [next] }).ok).toBe(true);
});
