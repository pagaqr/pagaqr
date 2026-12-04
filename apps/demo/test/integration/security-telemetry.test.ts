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
