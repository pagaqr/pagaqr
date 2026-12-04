import { describe, expect, test, vi } from "vitest";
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
  } as RequestInit);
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
