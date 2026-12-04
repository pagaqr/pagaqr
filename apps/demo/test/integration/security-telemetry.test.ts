import { createSafeLogger } from "pagaqr";
import { expect, test } from "vitest";
import { createDemoTelemetry } from "../../src/pagaqr/telemetry";

test("routes an ambiguous payment and a critical incident to distinct alert priorities", () => {
  const log: string[] = [];
  const alerts: string[] = [];
  const at = new Date("2026-12-04T00:00:00Z");
  const logger = createSafeLogger(
    createDemoTelemetry({
      log: (line) => {
        log.push(line);
      },
      alert: (line) => {
        alerts.push(line);
      },
    }),
    { now: () => at },
  );
  logger.event("notice_pending", { eventId: "private-fixture-id", body: "body-sentinel" });
  logger.event("payment_incident", { reason: "duplicate_payment", phone: "5556780198" });
  logger.event("order_access_denied", {});
  const parsed = (lines: string[]): unknown[] => lines.map((line): unknown => JSON.parse(line));
  expect(parsed(alerts)).toEqual([
    {
      event: "security_alert",
      component: "notice",
      occurredAt: at.toISOString(),
      priority: "review",
      signal: "notice_pending",
    },
    {
      event: "security_alert",
      component: "sdk",
      occurredAt: at.toISOString(),
      priority: "critical",
      signal: "payment_incident",
    },
  ]);
  expect(log).toHaveLength(3);
  const exposed = [...log, ...alerts].join("");
  for (const forbidden of ["private-fixture-id", "body-sentinel", "5556780198"])
    expect(exposed).not.toContain(forbidden);
});

test("signals repeated failures by payment and repeated notices by attempt at their threshold", () => {
  const alerts: string[] = [];
  const now = new Date("2026-12-04T00:00:00Z");
  let at = now;
  const logger = createSafeLogger(
    createDemoTelemetry({ log: () => undefined, alert: (line) => alerts.push(line) }),
    {
      now: () => at,
    },
  );
  const pending = (transactionId: string) => logger.event("notice_pending", { transactionId });
  const duplicate = (attemptId: string) => logger.event("notice_duplicate", { attemptId });
  const named = (signal: string) =>
    alerts
      .map((line) => JSON.parse(line) as { signal: string; correlation: string })
      .filter((entry) => entry.signal === signal);

  pending("tx-delayed-private");
  duplicate("try-redelivered-private");
  pending("tx-delayed-private");
  duplicate("try-redelivered-private");
  pending("tx-unrelated-private");
  duplicate("try-unrelated-private");
  expect(named("notice_pending_repeated")).toHaveLength(0);
  expect(named("notice_duplicate_repeated")).toHaveLength(0);
  pending("tx-delayed-private");
  duplicate("try-redelivered-private");
  expect(named("notice_pending_repeated")[0]?.correlation).toMatch(/^[a-f0-9]{64}$/);
  expect(named("notice_duplicate_repeated")[0]?.correlation).toMatch(/^[a-f0-9]{64}$/);

  logger.event("payment_incident", { reason: "duplicate_payment" });
  pending("tx-delayed-private");
  duplicate("try-redelivered-private");
  expect(named("payment_incident")).toHaveLength(1);
  expect(named("notice_pending_repeated")).toHaveLength(1);
  expect(named("notice_duplicate_repeated")).toHaveLength(1);
  at = new Date(now.getTime() + 600_000);
  pending("tx-delayed-private");
  duplicate("try-redelivered-private");
  expect(named("notice_pending_repeated")).toHaveLength(1);
  expect(named("notice_duplicate_repeated")).toHaveLength(1);
  expect(alerts.join("\n")).not.toContain("tx-delayed-private");
  expect(alerts.join("\n")).not.toContain("try-redelivered-private");
});
