import type { Channel, CheckoutPaymentState } from "./contract.js";
import type { ChargeError, ChargeOutcome, Event } from "./machine.js";

const STATES: ReadonlySet<string> = new Set<CheckoutPaymentState>([
  "pending",
  "charge_issued",
  "charge_uncertain",
  "paid",
  "fulfillment_queued",
  "expired",
  "cancelled",
]);

/** Each charge error with the only HTTP status the routes send it with. */
const CHARGE_ERRORS: Readonly<Record<ChargeError, number>> = {
  invalid_request: 400,
  forbidden: 403,
  order_not_found: 404,
  method_not_allowed: 405,
  active_attempt: 409,
  order_already_paid: 409,
  order_cancelled: 409,
  order_changed: 409,
  invalid_total: 422,
  push_limit: 429,
  store_limit: 429,
  gateway_rejected: 502,
  charges_disabled: 503,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

function isChannel(value: unknown): value is Channel {
  return value === "qr" || value === "push";
}

/** Turns a status route answer into an event. Nothing the server sent is ever shown as is. */
export async function readStatus(response: Response): Promise<Event> {
  if (response.status === 404) return { type: "statusFailed", failure: "not_found" };
  if (response.status === 403) return { type: "statusFailed", failure: "forbidden" };
  if (response.status === 503) return { type: "statusFailed", failure: "transient" };
  if (response.status !== 200) return { type: "statusFailed", failure: "unknown" };
  const body = await readJson(response);
  if (!isRecord(body) || typeof body["state"] !== "string") {
    return { type: "statusFailed", failure: "unknown" };
  }
  const channel = body["channel"];
  const state = STATES.has(body["state"]) ? (body["state"] as CheckoutPaymentState) : "unrecognized";
  return isChannel(channel) ? { type: "status", state, channel } : { type: "status", state };
}

/**
 * Turns a charge route answer into an outcome. Anything not exactly in the contract counts as
 * ambiguous: the charge may have been created, so the buyer is told not to pay again.
 */
export async function readCharge(response: Response): Promise<ChargeOutcome> {
  const body = await readJson(response);
  if (!isRecord(body)) return { kind: "ambiguous" };
  const kind = body["kind"];
  if ((response.status === 201 && kind === "qr") || (response.status === 202 && kind === "push_sent")) {
    const expiresAt = typeof body["expiresAt"] === "string" ? Date.parse(body["expiresAt"]) : NaN;
    return Number.isFinite(expiresAt) ? { kind, expiresAt } : { kind: "ambiguous" };
  }
  const error = body["error"];
  if (typeof error === "string" && Object.hasOwn(CHARGE_ERRORS, error)) {
    const code = error as ChargeError;
    if (CHARGE_ERRORS[code] === response.status) return { kind: "rejected", error: code };
  }
  return { kind: "ambiguous" };
}
