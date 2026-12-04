import "server-only";
import { systemClock } from "pagaqr";
import type { ClockPort, SafeLogEntry } from "pagaqr";

type OperationalEvent =
  "orders_database_error" | "payments_database_error" | "payments_unavailable" | "csp_violation";
type Entry =
  | SafeLogEntry
  | {
      readonly event: OperationalEvent;
      readonly component: "orders" | "payments" | "csp";
      readonly occurredAt: string;
      readonly fields: Readonly<Record<string, string | readonly string[]>>;
    };

const prior = new Map<string, "review" | "critical">([
  ["notice_pending", "review"],
  ["notice_signature_invalid", "review"],
  ["notice_receipt_conflict", "critical"],
  ["push_limit", "review"],
  ["cron_unauthorized", "review"],
  ["payment_incident", "critical"],
  ["reconcile_confirmation_discrepancy", "critical"],
  ["payments_database_error", "critical"],
  ["payments_unavailable", "critical"],
]);

export function createDemoTelemetry(channels: {
  log: (line: string) => void;
  alert: (line: string) => void;
}) {
  return (entry: Entry) => {
    channels.log(JSON.stringify(entry));
    const priority = prior.get(entry.event);
    if (!priority) return;
    channels.alert(
      JSON.stringify({
        event: "security_alert",
        component: entry.component,
        occurredAt: entry.occurredAt,
        priority,
        signal: entry.event,
      }),
    );
  };
}

export const writeDemoTelemetry = createDemoTelemetry({
  log: (line) => {
    process.stdout.write(line + "\n");
  },
  alert: (line) => {
    process.stderr.write(line + "\n");
  },
});

export function operationalEntry(
  event: OperationalEvent,
  component: "orders" | "payments" | "csp",
  fields: Readonly<Record<string, string | readonly string[]>> = {},
  clock: ClockPort = systemClock,
): Entry {
  return { event, component, occurredAt: clock.now().toISOString(), fields };
}
