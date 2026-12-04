import { randomUUID } from "node:crypto";
import { describe, expect, test, vi } from "vitest";
import { createSafeLogger, type SafeLogEntry } from "../../src/adapters/logger/index.js";
import { createNoticeRoute } from "../../src/adapters/fetch/notice-route.js";

const url = "https://shop.example.test/api/pagaqr/webhooks/pey";
function noticeRequest(parts: readonly Uint8Array[], type = "application/json") {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": type },
    duplex: "half",
    body: new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(part);
        controller.close();
      },
    }),
  });
}

describe("the notice HTTP boundary", () => {
  test("reads the original bytes up to the limit and stops beyond it", async () => {
    const first = new Uint8Array(32_768).fill(120);
    const second = new Uint8Array(32_768).fill(121);
    const handle = vi.fn().mockResolvedValue({ status: 200 });
    const receive = createNoticeRoute({ handlePaymentNotice: handle });
    const valid = await receive(noticeRequest([first, second], "application/json; charset=utf-8"));
    expect(valid.status).toBe(200);
    expect(handle.mock.calls[0]?.[0]).toMatchObject({ rawBody: new Uint8Array([...first, ...second]) });
    const oversized = await receive(noticeRequest([first, second, Uint8Array.of(122)]));
    expect(oversized.status).toBe(413);
    expect(handle).toHaveBeenCalledTimes(1);
    expect(oversized.headers.get("cache-control")).toBe("private, no-store");
  });

  test("requires the JSON media type before the SDK handler", async () => {
    const handle = vi.fn().mockResolvedValue({ status: 200 });
    const receive = createNoticeRoute({ handlePaymentNotice: handle });
    expect((await receive(noticeRequest([Uint8Array.of(123, 125)], "text/plain"))).status).toBe(415);
    expect(handle).not.toHaveBeenCalled();
  });

  test("retains the notice capacity until timed-out payment work settles", async () => {
    const deadline = new AbortController();
    const held = Promise.withResolvers<{ status: 200 }>();
    const started = Promise.withResolvers<void>();
    let calls = 0;
    const receive = createNoticeRoute(
      {
        handlePaymentNotice: () => {
          calls++;
          if (calls === 8) started.resolve();
          return calls <= 8 ? held.promise : Promise.resolve({ status: 200 });
        },
      },
      { deadline: () => deadline.signal },
    );
    const request = () => noticeRequest([Uint8Array.of(123, 125)]);
    const live = { receivedAt: new Date(0), signal: new AbortController().signal };
    const pending = Array.from({ length: 8 }, () => receive(request()));
    try {
      await started.promise;
      deadline.abort();
      expect((await Promise.all(pending)).map(({ status }) => status)).toEqual(Array(8).fill(503));
      expect((await receive(request(), live)).status).toBe(503);
      expect(calls).toBe(8);
    } finally {
      held.resolve({ status: 200 });
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    expect((await receive(request(), live)).status).toBe(200);
    expect(calls).toBe(9);
  });

  test("returns an unavailable response at the deadline while the payment handler is pending", async () => {
    const deadline = new AbortController();
    const handler = Promise.withResolvers<{ status: 200 }>();
    const started = Promise.withResolvers<void>();
    const handle = vi.fn(() => {
      started.resolve();
      return handler.promise;
    });
    const receive = createNoticeRoute({ handlePaymentNotice: handle }, { deadline: () => deadline.signal });
    const response = receive(noticeRequest([Uint8Array.of(123, 125)]));
    await started.promise;
    deadline.abort();
    try {
      const outcome = await Promise.race([
        response.then((value) => value.status),
        new Promise((r) => setTimeout(r, 30, "pending")),
      ]);
      expect(outcome).toBe(503);
    } finally {
      handler.resolve({ status: 200 });
    }
  });
});

test("classifies every POST result using only a fixed outcome", async () => {
  const logged: SafeLogEntry[] = [];
  const sentinel = randomUUID();
  const handler = vi
    .fn()
    .mockResolvedValueOnce({ status: 401 })
    .mockResolvedValueOnce({ status: 503 })
    .mockResolvedValueOnce({ status: 200 });
  const route = createNoticeRoute(
    { handlePaymentNotice: handler },
    { logger: createSafeLogger((entry) => logged.push(entry)) },
  );
  const request = (type: string, body = JSON.stringify({ sentinel })) =>
    new Request(url, { method: "POST", headers: { "content-type": type, "webhook-id": sentinel }, body });
  const outcomes = [
    await route(request("text/plain")),
    await route(request("application/json", sentinel.padEnd(65_537, " "))),
    await route(request("application/json")),
    await route(request("application/json")),
    await route(request("application/json")),
  ];
  expect(outcomes.map(({ status }) => status)).toEqual([415, 413, 401, 503, 200]);
  expect(handler).toHaveBeenCalledTimes(3);
  expect(logged.filter(({ event }) => event === "notice_http_result").map(({ fields }) => fields)).toEqual([
    { outcome: "unsupported_media_type" },
    { outcome: "too_large" },
    { outcome: "authentication_refused" },
    { outcome: "retry" },
    { outcome: "accepted" },
  ]);
  expect(JSON.stringify(logged)).not.toContain(sentinel);
});
