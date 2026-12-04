import "server-only";
import { systemClock } from "pagaqr";
import type { ClockPort, SafeLogEntry } from "pagaqr";

type OperationalEvent =
  | "orders_database_error"
  | "payments_database_error"
  | "payments_unavailable"
  | "order_acceptance_required"
  | "csp_violation";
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

const REPEAT_THRESHOLD = 3;
const NOTICE_WINDOW_MS = 600_000;
const MAX_NOTICE_KEYS = 512;

function trackNoticeRepetition() {
  const observations = new Map<string, number[]>();
  return (entry: Entry) => {
    const correlation =
      entry.event === "notice_pending"
        ? entry.fields["transactionIdHash"]
        : entry.event === "notice_duplicate"
          ? entry.fields["attemptIdHash"]
          : undefined;
    if (typeof correlation !== "string" || !/^[a-f0-9]{64}$/.test(correlation)) return undefined;

    const at = Date.parse(entry.occurredAt);
    if (!Number.isFinite(at)) return undefined;
    const key = `${entry.event}:${correlation}`;
    const relevant = (observations.get(key) ?? []).filter(
      (time) => at >= time && at - time < NOTICE_WINDOW_MS,
    );
    observations.delete(key);
    if (observations.size >= MAX_NOTICE_KEYS) {
      const oldest = observations.keys().next();
      if (!oldest.done) observations.delete(oldest.value);
    }
    observations.set(key, [...relevant, at].slice(-REPEAT_THRESHOLD));
    return relevant.length === REPEAT_THRESHOLD - 1 ? correlation : undefined;
  };
}

export function createDemoTelemetry(channels: {
  log: (line: string) => void;
  alert: (line: string) => void;
}) {
  const track = trackNoticeRepetition();
  return (entry: Entry) => {
    channels.log(JSON.stringify(entry));
    const correlation = track(entry);
    if (correlation)
      channels.alert(
        JSON.stringify({
          event: "security_alert",
          component: entry.component,
          occurredAt: entry.occurredAt,
          priority: "review",
          signal: entry.event + "_repeated",
          correlation,
        }),
      );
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
