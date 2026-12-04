import "server-only";
import { PagaqrStartupError } from "pagaqr/app";
import { StoreDatabaseNotReady } from "../store/database-role";
import { parsePaymentConfig, type PaymentConfig } from "./config";
import { operationalEntry, writeDemoTelemetry } from "./telemetry";

type Env = Readonly<Record<string, string | undefined>>;

/** The payments could not start: the codes say why, and never carry a configuration value. */
export class PaymentsUnavailable extends Error {
  constructor(readonly codes: readonly string[]) {
    super("Payments are unavailable");
  }
}

export interface PaymentsLoader<T> {
  /** The one composition of this instance; it starts on first use and never half configured. */
  get(): Promise<T>;
}

/** A failed startup is retried at most this often, so a broken deploy does not hammer the database or pey. */
const RETRY_AFTER_MS = 5_000;

function reportUnavailable(codes: readonly string[], log?: (line: string) => void) {
  const entry = operationalEntry("payments_unavailable", "payments", { codes });
  if (log) log(JSON.stringify(entry));
  else writeDemoTelemetry(entry);
}

function codesOf(cause: unknown): readonly string[] {
  if (cause instanceof PaymentsUnavailable) return cause.codes;
  if (cause instanceof StoreDatabaseNotReady) return [cause.code];
  // Only the SDK's typed startup error names its violations; anything else may carry data and is reported by kind.
  return cause instanceof PagaqrStartupError ? cause.codes : ["startup_failed"];
}

export function createPaymentsLoader<T>(deps: {
  readonly env: () => Env;
  readonly start: (config: PaymentConfig) => Promise<T>;
  readonly now?: () => number;
  readonly log?: (line: string) => void;
}): PaymentsLoader<T> {
  const now = deps.now ?? Date.now;
  let running: Promise<T> | undefined;
  let failure: { readonly at: number; readonly error: PaymentsUnavailable } | undefined;

  const fail = (codes: readonly string[]) => {
    const error = new PaymentsUnavailable(codes);
    failure = { at: now(), error };
    reportUnavailable(codes, deps.log);
    return error;
  };

  return {
    get() {
      if (running) return running;
      if (failure && now() - failure.at < RETRY_AFTER_MS) return Promise.reject(failure.error);
      const parsed = parsePaymentConfig(deps.env());
      if (!parsed.ok) return Promise.reject(fail(parsed.problems));
      const attempt = deps.start(parsed.config).catch((cause: unknown) => {
        // A failed startup is never kept: the next request after the spacing tries again.
        running = undefined;
        throw fail(codesOf(cause));
      });
      running = attempt;
      return attempt;
    },
  };
}

/** What every payment route answers while the payments cannot start. */
export function unavailableResponse(cause: unknown, log?: (line: string) => void): Response {
  if (!(cause instanceof PaymentsUnavailable)) reportUnavailable(codesOf(cause), log);
  return Response.json(
    { error: "unavailable" },
    { status: 503, headers: { "Cache-Control": "private, no-store" } },
  );
}
