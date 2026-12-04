import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import ts from "typescript";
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
  expect(writes.map(({ event, fields }) => ({ event, fields }))).toEqual([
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
  logger.event("notice_unrecognized", { eventId: "msg_test_event_24" });
  logger.event("notice_unmatched", { eventId: "5556011234" });
  logger.event("notice_unmatched", { eventId: "002180000118359710" });
  logger.event("notice_signature_invalid", { eventId, errorName: "TypeError" });
  logger.event("notice_too_large", { eventId });
  logger.event("toString", { eventId });
  logger.event("private event payload", { eventId });
  const eventIdHash = "bfd20c7280d3b3310a3a54e129a9cec14b6f998f8b8545d285eb0887f44a92d3";
  const otherIdHash = "dece69ded0818eb0b2fb0fa2540b3196acf7d2ca88ddff4e27266ab64bf5fba0";
  expect(writes.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_unrecognized", fields: { eventIdHash } },
    { event: "notice_unmatched", fields: { eventIdHash } },
    { event: "notice_unrecognized", fields: { eventIdHash: otherIdHash } },
    { event: "notice_unmatched", fields: {} },
    { event: "notice_unmatched", fields: {} },
    { event: "notice_signature_invalid", fields: {} },
    { event: "notice_too_large", fields: {} },
  ]);
  expect(JSON.stringify(writes)).not.toContain(eventId);
});

function diagnosticEvents(): string[] {
  const url = new URL("../../src/adapters/logger/index.ts", import.meta.url);
  const source = ts.createSourceFile("logger.ts", readFileSync(url, "utf8"), ts.ScriptTarget.Latest);
  const map = source.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .find(({ name }) => ts.isIdentifier(name) && name.text === "fieldsByEvent")?.initializer;
  const entries = map && ts.isNewExpression(map) ? map.arguments?.[0] : undefined;
  if (!entries || !ts.isArrayLiteralExpression(entries)) throw new Error("Expected the logger allowlist");
  return entries.elements.map((entry) => {
    const name = ts.isArrayLiteralExpression(entry) ? entry.elements[0] : undefined;
    if (!name || !ts.isStringLiteral(name)) throw new Error("Expected a literal logger event name");
    return name.text;
  });
}

test("never writes a trap value", () => {
  const events = diagnosticEvents();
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
        const offset = writes.length;
        const fields = {
          eventId: value,
          transactionId: value,
          phone: value,
          errorName: value,
          rawBody: value,
          headers: value,
          apiKey: value,
          randomField: value,
        };
        for (const event of events) {
          logger.event(event, fields);
        }
        logger.error(Object.assign(new Error(value), { name: value, stack: value, cause: value }));
        expect(writes.slice(offset).map(({ event }) => event)).toEqual([...events, "sdk_error"]);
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
  expect(writes.map(({ event, fields }) => ({ event, fields }))).toEqual([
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
  expect(writes.map(({ event, fields }) => ({ event, fields }))).toEqual([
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
  using fixture = mkdtempDisposableSync(join(tmpdir(), "pagaqr-clock-boundary-"));
  const files = {
    "app/nested/ambient.ts": "Date.now();",
    "adapters/nested/ambient.ts": "new Date();",
    "adapters/clock/ambient.ts": "globalThis.Date.now();",
    "adapters/clock/index.ts": "new Date();",
    // A folder nobody listed is walked as well, and so is the root of the source.
    "composition/nested/ambient.ts": "Date.now();",
    "ambient.ts": "Date.now();",
  };
  for (const [name, source] of Object.entries(files)) {
    const path = join(fixture.path, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }
  const found = scanSdkClockBoundary(fixture.path).map((line) =>
    relative(fixture.path, line).replaceAll("\\", "/"),
  );
  expect(found.sort()).toEqual([
    "adapters/clock/ambient.ts:1: globalThis.Date",
    "adapters/nested/ambient.ts:1: Date",
    "ambient.ts:1: Date",
    "app/nested/ambient.ts:1: Date",
    "composition/nested/ambient.ts:1: Date",
  ]);
});

test("uses the supplied clock and the fixed component of a security event", () => {
  const at = new Date("2026-12-01T12:01:00Z");
  const writes: sdk.SafeLogEntry[] = [];
  const logger = sdk.createSafeLogger((entry) => writes.push(entry), { now: () => at });
  logger.event("order_access_denied", { component: "sentinel-component", occurredAt: "sentinel-time" });
  expect(writes).toEqual([
    { event: "order_access_denied", component: "fetch", occurredAt: at.toISOString(), fields: {} },
  ]);
});
