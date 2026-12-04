import { createHash } from "node:crypto";
import type { IncidentReason } from "../../core/decision.js";
import type { DiagnosticLoggerPort } from "../../ports/diagnostics.js";

export interface SafeLogEntry {
  readonly event: string;
  readonly fields: Readonly<Record<string, string>>;
}

const SAFE_LOGGER: unique symbol = Symbol("pagaqr.safeLogger");
const issuedLoggers = new WeakSet<object>();

export interface SafeLogger extends DiagnosticLoggerPort {
  readonly [SAFE_LOGGER]: true;
}

const ERROR_NAMES = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "EvalError",
  "URIError",
  "AggregateError",
  "AbortError",
  "TimeoutError",
]);

function fingerprint(value: string): string | undefined {
  // Numeric identifiers may be a phone or a CLABE. Never leave a guessable digest for those.
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value) || /^\d+$/.test(value)) return undefined;
  return createHash("sha256").update(value).digest("hex");
}

function maskPhone(value: string): string | undefined {
  if (!/^\d{10}$/.test(value)) return undefined;
  return `******${value.slice(-4)}`;
}

// Every reason the core can give: the compiler fails here when a new one is added without it.
const INCIDENT_REASONS: Readonly<Record<IncidentReason, true>> = {
  amount_short: true,
  amount_excess: true,
  unexpected_fee_or_tip: true,
  inconsistent_breakdown: true,
  notice_and_query_mismatch: true,
  duplicate_payment: true,
  late_payment: true,
  unknown_attempt: true,
  account_mismatch: true,
  unexpected_transaction_kind: true,
  stale_order_version: true,
  inexact_amount: true,
  breakdown_missing: true,
  invalid_order_total: true,
};
const isIncidentReason = (value: string): value is IncidentReason => Object.hasOwn(INCIDENT_REASONS, value);

const fieldsByName = {
  eventId: { output: "eventIdHash", encode: fingerprint },
  phone: { output: "phone", encode: maskPhone },
  errorName: {
    output: "errorName",
    encode: (value: string) => (ERROR_NAMES.has(value) ? value : undefined),
  },
  reason: {
    output: "reason",
    encode: (value: string) => (isIncidentReason(value) ? value : undefined),
  },
};

const fieldsByEvent = new Map<string, readonly (keyof typeof fieldsByName)[]>([
  ["notice_too_large", []],
  ["notice_signature_invalid", []],
  ["notice_unrecognized", ["eventId"]],
  ["notice_unmatched", ["eventId"]],
  ["push_limit", ["phone"]],
  ["multiple_phones_in_session", ["phone"]],
  ["reconcile_listing_unavailable", []],
  ["payment_incident", ["reason"]],
  ["sdk_error", ["errorName"]],
  ["bank_account_unverified", []],
]);

export function assertSafeLogger(logger: unknown): asserts logger is SafeLogger {
  if (typeof logger !== "object" || logger === null || !issuedLoggers.has(logger)) {
    throw new TypeError("logger is required and must come from createSafeLogger");
  }
}

/** The destination may write synchronously or return a promise. Its result is ignored. */
export function createSafeLogger(destination: (entry: SafeLogEntry) => unknown): SafeLogger {
  const write = (entry: SafeLogEntry) => {
    void Promise.resolve(destination(entry)).catch(() => undefined);
  };
  const event: DiagnosticLoggerPort["event"] = (name, fields) => {
    const allowed = fieldsByEvent.get(name);
    if (!allowed) return;
    const safeFields: Record<string, string> = {};
    for (const key of allowed) {
      const value: unknown = Object.getOwnPropertyDescriptor(fields, key)?.value;
      if (typeof value !== "string") continue;
      const { output, encode } = fieldsByName[key];
      const encoded = encode(value);
      if (encoded !== undefined) safeFields[output] = encoded;
    }
    try {
      write({ event: name, fields: safeFields });
    } catch {
      // A failed log destination cannot change a payment outcome.
    }
  };
  const logger: SafeLogger = Object.freeze({
    [SAFE_LOGGER]: true as const,
    event,
    error(cause: unknown) {
      let name = "Error";
      try {
        if (cause instanceof Error) name = cause.name;
      } catch {
        // A custom error accessor cannot replace the safety response.
      }
      event("sdk_error", { errorName: name });
    },
  });
  issuedLoggers.add(logger);
  return logger;
}
