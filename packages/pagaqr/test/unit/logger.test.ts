import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { expect, test, vi } from "vitest";
import * as sdk from "../../src/index.js";
import { scanSdkClockBoundary, wallClockReads } from "./support/clock-boundary.js";

const src = fileURLToPath(new URL("../../src", import.meta.url));

function capture() {
  expect(typeof sdk.createSafeLogger).toBe("function");
  const writes: sdk.SafeLogEntry[] = [];
  return { logger: sdk.createSafeLogger((entry) => writes.push(entry)), writes };
}

test("enforces the diagnostic boundary and injects the clock", () => {
  const { logger, writes } = capture();
  logger.event("notice_signature_invalid", { headers: "fixture-header", eventId: "synthetic-sender-id" });
  logger.event("push_limit", { phone: "5556011234" });
  logger.error(new TypeError("a private detail"));
  expect(writes).toEqual([
    { event: "notice_signature_invalid", fields: {} },
    { event: "push_limit", fields: { phone: "******1234" } },
    { event: "sdk_error", fields: { errorName: "TypeError" } },
  ]);
  expect(sdk.systemClock.now().getTime()).toBeGreaterThan(0);
  expect(scanSdkClockBoundary(src)).toEqual([]);
});

test("filters event names and allows only their own fields", () => {
  const { logger, writes } = capture();
  const eventId = "msg_test_event_23";
  logger.event("notice_unrecognized", { eventId, body: "private body", phone: "5556011234" });
  logger.event("notice_unmatched", { eventId, amount: 500 });
  logger.event("notice_unmatched", { eventId: "5556011234" });
  logger.event("notice_unmatched", { eventId: "002180000118359710" });
  logger.event("notice_signature_invalid", { eventId, errorName: "TypeError" });
  logger.event("notice_too_large", { eventId });
  logger.event("toString", { eventId });
  logger.event("private event payload", { eventId });
  const eventIdHash = writes[0]?.fields["eventIdHash"];
  expect(eventIdHash).toMatch(/^[a-f0-9]{64}$/);
  expect(writes).toEqual([
    { event: "notice_unrecognized", fields: { eventIdHash } },
    { event: "notice_unmatched", fields: { eventIdHash } },
    { event: "notice_unmatched", fields: {} },
    { event: "notice_unmatched", fields: {} },
    { event: "notice_signature_invalid", fields: {} },
    { event: "notice_too_large", fields: {} },
  ]);
  expect(JSON.stringify(writes)).not.toContain(eventId);
});

test("never writes a trap value", () => {
  const digits = (length: number) =>
    fc.array(fc.integer({ min: 0, max: 9 }), { minLength: length, maxLength: length }).map((x) => x.join(""));
  const property = fc.check(
    fc.property(fc.stringMatching(/^[a-z0-9]{12,24}$/), digits(18), digits(10), (suffix, clabe, phone) => {
      const apiKey = `fixture_key_${suffix}`;
      const webhook = "whsec_" + Buffer.from(suffix.padEnd(24, "x")).toString("base64");
      const body = JSON.stringify({ clabe, phone, key: apiKey });
      const header = `Bearer ${apiKey}`;
      const traps = [apiKey, webhook, clabe, phone, body, header];
      const { logger, writes } = capture();
      for (const value of traps) {
        const fields = {
          eventId: value,
          phone: value,
          errorName: value,
          rawBody: value,
          headers: value,
          apiKey: value,
          randomField: value,
        };
        for (const event of [
          "notice_too_large",
          "notice_signature_invalid",
          "notice_unrecognized",
          "notice_unmatched",
          "push_limit",
          "multiple_phones_in_session",
          "sdk_error",
        ]) {
          logger.event(event, fields);
        }
        logger.error(Object.assign(new Error(value), { name: value, stack: value, cause: value }));
      }
      const serialized = JSON.stringify(writes);
      expect(writes.length).toBeGreaterThan(0);
      for (const value of traps) expect(serialized).not.toContain(value);
    }),
    { numRuns: 100 },
  );
  expect(property.failed, `fast-check seed ${property.seed}, path ${property.counterexamplePath ?? ""}`).toBe(
    false,
  );
});

test("reports only an allowed error name and never error details", () => {
  const { logger, writes } = capture();
  logger.error(new TypeError("private message", { cause: new Error("private cause") }));
  logger.error(Object.assign(new Error("another message"), { name: "private-name" }));
  logger.error("private thrown value");
  expect(writes).toEqual([
    { event: "sdk_error", fields: { errorName: "TypeError" } },
    { event: "sdk_error", fields: {} },
    { event: "sdk_error", fields: { errorName: "Error" } },
  ]);
});

test("masks only a ten digit phone on events that allow it", () => {
  const { logger, writes } = capture();
  logger.event("push_limit", { phone: "5556011234" });
  logger.event("multiple_phones_in_session", { phone: "0123456789" });
  logger.event("push_limit", { phone: "555601123" });
  logger.event("push_limit", { phone: "002180000118359710" });
  logger.event("push_limit", { phone: 5556011234 });
  logger.event("notice_unmatched", { phone: "5556011234" });
  expect(writes).toEqual([
    { event: "push_limit", fields: { phone: "******1234" } },
    { event: "multiple_phones_in_session", fields: { phone: "******6789" } },
    { event: "push_limit", fields: {} },
    { event: "push_limit", fields: {} },
    { event: "push_limit", fields: {} },
    { event: "notice_unmatched", fields: {} },
  ]);
});

test("provides an injectable clock at the wall time", () => {
  expect(sdk.systemClock).toBeDefined();
  vi.useFakeTimers();
  try {
    vi.setSystemTime(1_797_777_777_789);
    const clock: sdk.ClockPort = sdk.systemClock;
    expect(clock.now().getTime()).toBe(1_797_777_777_789);
    expect(clock.now()).not.toBe(clock.now());
  } finally {
    vi.useRealTimers();
  }
});

test("differentiates wall time reads from explicit conversions", () => {
  expect(
    wallClockReads(
      "explicit.ts",
      `
    const fromSeconds = new Date(seconds * 1000);
    const copy: Date = new (globalThis.Date)(fromSeconds.getTime());
    const midnight = Date.UTC(2026, 0, 1);
    const parsed = globalThis["Date"]["parse"](raw);
  `,
    ),
  ).toEqual([]);
  expect(
    wallClockReads(
      "ambient.ts",
      `new Date();
    Date(0);
    Date.now();
    new globalThis.Date();
    globalThis["Date"]["now"]();
    const ParseDate = Date;
    const { Date: Clock } = globalThis;
    new Date(...times);
  `,
    ),
  ).toHaveLength(8);
});

test("keeps wall-clock reads inside the clock adapter", () => {
  expect(scanSdkClockBoundary(src)).toEqual([]);
});
