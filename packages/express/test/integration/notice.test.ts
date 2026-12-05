import { createHash, createHmac } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import type { OrderId } from "pagaqr";
import { createNoticeRoute } from "pagaqr/fetch";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createExpressHandler } from "../../src/index.js";
import { confirmations, listen, openShop, ORIGIN, send, type Server, type Shop } from "./support/shop.js";

// pey's notice through Express: the receiver must see the bytes pey signed, exactly as they arrived.

const ORDER = "order-notice";
const LIMIT = 65_536;
let shop: Shop;
let server: Server | undefined;
let received: { digest: string; length: number }[];
let caught: unknown[];

beforeEach(async () => {
  shop = await openShop([ORDER]);
  received = [];
  caught = [];
});
afterEach(async () => {
  try {
    await server?.close();
  } finally {
    server = undefined;
    await shop.dispose();
  }
});

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** The notice route on the real composition, observed where the receiver takes the raw body. */
function noticeRoute() {
  return createNoticeRoute({
    handlePaymentNotice: (input) => {
      received.push({ digest: sha(input.rawBody), length: input.rawBody.byteLength });
      return shop.pagaqr.handlePaymentNotice(input);
    },
  });
}

async function mount(options: { parserFirst?: boolean; bodyTimeoutMs?: number } = {}) {
  const app = express();
  const route = noticeRoute();
  if (options.parserFirst) app.use(express.json());
  app.post(
    "/api/pagaqr/notice",
    createExpressHandler((request) => route(request), {
      storeOrigin: ORIGIN,
      ...(options.bodyTimeoutMs === undefined ? {} : { bodyTimeoutMs: options.bodyTimeoutMs }),
    }),
  );
  // Express tells an error handler apart by its four parameters, so `_next` must stay.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    caught.push(error);
    res.status(500).end();
  };
  app.use(onError);
  server = await listen(app);
  return server.port;
}

/** A paid charge and the notice pey would send, re-signed over a pretty-printed multibyte body. */
async function signedNotice() {
  const started = await shop.pagaqr.startCharge({
    orderId: ORDER as OrderId,
    expectedVersion: 1,
    channel: "qr",
  });
  if (started.kind !== "qr") throw new Error("not charged: " + started.kind);
  const { transactionId } = shop.mock.pay(started.chargeId);
  const prepared = await shop.mock.prepareWebhook(transactionId);
  const body = JSON.stringify({ ...JSON.parse(prepared.body), note: "Pagó en café ☕ 😀" }, null, 2);
  const id = prepared.headers["webhook-id"];
  const timestamp = new Date();
  const headers = {
    "content-type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "webhook-signature": sign(id, timestamp, body),
  };
  return { body: new TextEncoder().encode(body), headers };
}

function sign(id: string, timestamp: Date, body: string): string {
  const key = Buffer.from(shop.mock.webhookSecret.replace(/^whsec_/, ""), "base64");
  const seconds = Math.floor(timestamp.getTime() / 1000);
  return "v1," + createHmac("sha256", key).update(`${id}.${seconds}.${body}`).digest("base64");
}

/** Splits the bytes so that a segment boundary falls inside a multibyte character. */
function segments(bytes: Uint8Array): Uint8Array[] {
  const cut = bytes.indexOf(0xf0) + 2;
  return [bytes.subarray(0, 7), bytes.subarray(7, cut), bytes.subarray(cut)];
}

const fetchNotice = (body: Uint8Array, headers: Record<string, string>) =>
  noticeRoute()(new Request(ORIGIN + "/api/pagaqr/notice", { method: "POST", headers, body }));

test("hands the receiver a segmented multibyte notice byte for byte and confirms it once", async () => {
  const port = await mount();
  const { body, headers } = await signedNotice();
  const answer = await send(port, {
    method: "POST",
    path: "/api/pagaqr/notice",
    headers,
    segments: segments(body),
  });
  const replay = await fetchNotice(body, headers);
  expect(received).toEqual([
    { digest: sha(body), length: body.byteLength },
    { digest: sha(body), length: body.byteLength },
  ]);
  expect(answer.status).toBe(200);
  expect(answer.status).toBe(replay.status);
  expect(answer.headers["cache-control"]).toBe(replay.headers.get("Cache-Control"));
  expect(await confirmations(shop)).toBe(1);
});

test("rejects a notice changed by one space after signing or signed with another secret", async () => {
  const port = await mount();
  const { body, headers } = await signedNotice();
  const text = new TextDecoder().decode(body);
  const spaced = new TextEncoder().encode(text.replace('{\n  "', '{\n   "'));
  const forged = { ...headers, "webhook-signature": "v1," + Buffer.alloc(32, 1).toString("base64") };
  for (const [bytes, signed] of [
    [spaced, headers],
    [body, forged],
  ] as const) {
    const answer = await send(port, {
      method: "POST",
      path: "/api/pagaqr/notice",
      headers: signed,
      segments: [bytes],
    });
    expect(answer.status).toBe(401);
    expect(answer.status).toBe((await fetchNotice(bytes, signed)).status);
  }
  expect(await confirmations(shop)).toBe(0);
});

test("fails closed with a diagnosable error when an earlier parser consumed the body", async () => {
  const port = await mount({ parserFirst: true });
  const { body, headers } = await signedNotice();
  const answer = await send(port, { method: "POST", path: "/api/pagaqr/notice", headers, segments: [body] });
  expect(answer.status).toBe(500);
  expect(caught).toEqual([expect.objectContaining({ code: "PAGAQR_BODY_CONSUMED" })]);
  expect(received).toEqual([]);
  expect(await confirmations(shop)).toBe(0);
});

test("takes the receiver's decision at the size limit and one byte above, and stops reading", async () => {
  const port = await mount();
  const headers = { "content-type": "application/json" };
  const atLimit = new Uint8Array(LIMIT).fill(0x20);
  const above = new Uint8Array(LIMIT + 1).fill(0x20);
  const huge = new Uint8Array(4 * 1024 * 1024).fill(0x20);
  const path = "/api/pagaqr/notice";
  expect((await send(port, { method: "POST", path, headers, segments: [atLimit] })).status).toBe(
    (await fetchNotice(atLimit, headers)).status,
  );
  expect((await send(port, { method: "POST", path, headers, segments: [above] })).status).toBe(
    (await fetchNotice(above, headers)).status,
  );
  const cut = await send(port, { method: "POST", path, headers, segments: [huge] });
  expect([atLimit, above].map((bytes) => bytes.byteLength)).toEqual([LIMIT, LIMIT + 1]);
  expect(cut.status).toBe(413);
  // The route refuses a body over the limit itself, so only the bodies at the limit reach the receiver.
  expect(received.map(({ length }) => length)).toEqual([LIMIT, LIMIT]);
});

test("applies the read budget to a body that never ends", async () => {
  const port = await mount({ bodyTimeoutMs: 300 });
  const started = Date.now();
  const answer = await send(port, {
    method: "POST",
    path: "/api/pagaqr/notice",
    headers: { "content-type": "application/json", "content-length": "100" },
    segments: [new TextEncoder().encode('{"type":')],
    end: false,
  });
  expect(answer.status).toBe(408);
  expect(answer.headers["cache-control"]).toBe("private, no-store");
  expect(Date.now() - started).toBeLessThan(5_000);
  expect(received).toEqual([]);
  expect(await confirmations(shop)).toBe(0);
});
