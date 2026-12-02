import { createHash } from "node:crypto";
import type { LoggerPort } from "../../ports/outbound.js";

export interface SafeLogEntry {
  readonly event: string;
  readonly fields: Readonly<Record<string, string>>;
}

export interface SafeLogger extends LoggerPort {
  error(cause: unknown): void;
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

const fieldsByName = {
  eventId: { output: "eventIdHash", encode: fingerprint },
  phone: { output: "phone", encode: maskPhone },
  errorName: {
    output: "errorName",
    encode: (value: string) => (ERROR_NAMES.has(value) ? value : undefined),
  },
};

const fieldsByEvent = new Map<string, readonly (keyof typeof fieldsByName)[]>([
  ["notice_too_large", []],
  ["notice_signature_invalid", []],
  ["notice_unrecognized", ["eventId"]],
  ["notice_unmatched", ["eventId"]],
  ["push_limit", ["phone"]],
  ["multiple_phones_in_session", ["phone"]],
  ["sdk_error", ["errorName"]],
]);

export function createSafeLogger(write: (entry: SafeLogEntry) => void): SafeLogger {
  const event: LoggerPort["event"] = (name, fields) => {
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
    write({ event: name, fields: safeFields });
  };
  return {
    event,
    error(cause) {
      event("sdk_error", { errorName: cause instanceof Error ? cause.name : "Error" });
    },
  };
}
