import type { Channel, CheckoutPaymentState } from "./contract.js";

/** What the buyer sees. Every view comes from a server answer, never from the browser clock. */
export type View =
  | { readonly kind: "loading" }
  | { readonly kind: "choose" }
  | { readonly kind: "preparing" }
  | { readonly kind: "waiting"; readonly channel: Channel | undefined }
  | { readonly kind: "confirming" }
  | { readonly kind: "unknown" }
  | { readonly kind: "paid" }
  | { readonly kind: "expired" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "changed" }
  | { readonly kind: "not_found" }
  | { readonly kind: "blocked" }
  | { readonly kind: "forbidden" };

/** A charge error the buyer can act on from the channel choice. */
export type ChargeNotice =
  | "invalid_request"
  | "forbidden"
  | "method_not_allowed"
  | "push_limit"
  | "store_limit"
  | "gateway_rejected"
  | "charges_disabled";

/** What the channel choice tells the buyer: a charge error, or that a lost answer created nothing. */
export type Notice = ChargeNotice | "no_charge";

export type ChargeError =
  | ChargeNotice
  | "order_not_found"
  | "active_attempt"
  | "order_already_paid"
  | "order_cancelled"
  | "order_changed"
  | "invalid_total";

export type ChargeOutcome =
  | { readonly kind: "qr" | "push_sent"; readonly expiresAt: number }
  /** Uncertain, unavailable, a dropped network or an unreadable answer: the charge may exist. */
  | { readonly kind: "ambiguous" }
  | { readonly kind: "rejected"; readonly error: ChargeError };

export type StatusFailure = "transient" | "not_found" | "forbidden" | "unknown";

export type Event =
  | {
      readonly type: "status";
      readonly state: CheckoutPaymentState | "unrecognized";
      readonly channel?: Channel;
      /** When the answer arrived, in epoch ms. */
      readonly at?: number;
    }
  | { readonly type: "statusFailed"; readonly failure: StatusFailure }
  | { readonly type: "chargeStarted"; readonly channel: Channel; readonly at: number }
  | { readonly type: "chargeSettled"; readonly outcome: ChargeOutcome }
  | { readonly type: "imageFailed" }
  | { readonly type: "reloadImage" }
  | { readonly type: "checkAgain" }
  | { readonly type: "reset" };

export interface State {
  readonly view: View;
  readonly notice: Notice | undefined;
  /** A charge request is on its way; a read that still says pending cannot reopen the choice. */
  readonly submitting: boolean;
  /** The channel last used in this mount, offered first when a new charge is needed. */
  readonly lastChannel: Channel | undefined;
  /** When the server said the current charge expires, in epoch ms. Unknown after a reload. */
  readonly expiresAt: number | undefined;
  readonly qrRevision: number;
  readonly qrBroken: boolean;
  readonly failures: number;
  /** Raised once after five failed reads in a row, until a read succeeds. */
  readonly trouble: boolean;
  readonly unreadable: boolean;
  /** Bumped whenever the status must be read right away. */
  readonly checkNow: number;
  /** When the last charge request was sent, in epoch ms. */
  readonly chargeSentAt: number | undefined;
  /** After a lost charge answer, a pending read cannot reopen the choice before this time. */
  readonly holdUntil: number | undefined;
  /** The buyer asked for a new charge: until another state arrives, expired means the order can be charged. */
  readonly regenerating: boolean;
}

export const TROUBLE_AFTER = 5;

/** How long a lost charge answer keeps the choice closed: longer than the store waits on pey. */
export const LOST_ANSWER_HOLD_MS = 15_000;

export const initialState: State = {
  view: { kind: "loading" },
  notice: undefined,
  submitting: false,
  lastChannel: undefined,
  expiresAt: undefined,
  qrRevision: 0,
  qrBroken: false,
  failures: 0,
  trouble: false,
  unreadable: false,
  checkNow: 0,
  chargeSentAt: undefined,
  holdUntil: undefined,
  regenerating: false,
};

const FINAL_VIEWS: ReadonlySet<View["kind"]> = new Set([
  "paid",
  "expired",
  "cancelled",
  "changed",
  "not_found",
  "blocked",
  "forbidden",
]);

/** A final view needs no more reads: only the server could change it, and it already decided. */
export function isFinal(view: View): boolean {
  return FINAL_VIEWS.has(view.kind);
}

function viewForState(state: CheckoutPaymentState, channel: Channel | undefined): View {
  switch (state) {
    case "pending":
      return channel ? { kind: "preparing" } : { kind: "choose" };
    case "charge_issued":
      return { kind: "waiting", channel };
    case "charge_uncertain":
      return { kind: "confirming" };
    case "paid":
    case "fulfillment_queued":
      return { kind: "paid" };
    case "expired":
      return { kind: "expired" };
    case "cancelled":
      return { kind: "cancelled" };
  }
  return state satisfies never;
}

function onStatus(current: State, event: Extract<Event, { type: "status" }>): State {
  const read = { ...current, failures: 0, trouble: false, unreadable: false, regenerating: false };
  if (event.state === "expired" && current.regenerating) {
    return { ...read, view: { kind: "choose" }, expiresAt: undefined, qrBroken: false, notice: undefined };
  }
  // The order's last charge is the one already over or refused: it says nothing about the choice the buyer has
  // open, nor about the charge on its way.
  if (event.state === "expired" && (current.view.kind === "choose" || current.submitting)) return read;
  if (event.state === "unrecognized") return { ...read, view: { kind: "unknown" } };
  if (event.state === "pending" && !event.channel && current.submitting) return read;
  if (event.state === "pending" && !event.channel && current.holdUntil !== undefined) {
    // Until the hold ends the charge may still be on its way; after it, the server says none exists.
    if ((event.at ?? Number.NEGATIVE_INFINITY) < current.holdUntil) return read;
    return { ...read, view: { kind: "choose" }, notice: "no_charge", holdUntil: undefined };
  }
  const channel = event.channel ?? (event.state === "charge_issued" ? current.lastChannel : undefined);
  const view = viewForState(event.state, channel);
  const waiting = view.kind === "waiting";
  return {
    ...read,
    view,
    lastChannel: channel ?? current.lastChannel,
    expiresAt: waiting ? current.expiresAt : undefined,
    qrBroken: waiting ? current.qrBroken : false,
    notice: view.kind === "choose" ? current.notice : undefined,
    holdUntil: undefined,
  };
}

function onCharge(current: State, outcome: ChargeOutcome): State {
  const settled = { ...current, submitting: false };
  switch (outcome.kind) {
    case "qr":
      return {
        ...settled,
        view: { kind: "waiting", channel: "qr" },
        expiresAt: outcome.expiresAt,
        qrRevision: current.qrRevision + 1,
        qrBroken: false,
      };
    case "push_sent":
      return { ...settled, view: { kind: "waiting", channel: "push" }, expiresAt: outcome.expiresAt };
    case "ambiguous":
      return {
        ...settled,
        view: { kind: "confirming" },
        checkNow: current.checkNow + 1,
        holdUntil:
          current.chargeSentAt === undefined ? undefined : current.chargeSentAt + LOST_ANSWER_HOLD_MS,
      };
    case "rejected":
      return onRejected(settled, outcome.error);
  }
}

function onRejected(current: State, error: ChargeError): State {
  switch (error) {
    case "active_attempt":
    case "order_already_paid":
    case "order_cancelled":
      return { ...current, view: { kind: "preparing" }, checkNow: current.checkNow + 1 };
    case "push_limit":
      return { ...current, view: { kind: "preparing" }, notice: error, checkNow: current.checkNow + 1 };
    case "order_changed":
      return { ...current, view: { kind: "changed" } };
    case "invalid_total":
      return { ...current, view: { kind: "blocked" } };
    case "order_not_found":
      return { ...current, view: { kind: "not_found" } };
    case "invalid_request":
    case "forbidden":
    case "method_not_allowed":
    case "store_limit":
    case "gateway_rejected":
    case "charges_disabled":
      return { ...current, view: { kind: "choose" }, notice: error };
  }
}

function onStatusFailed(current: State, failure: StatusFailure): State {
  if (failure === "not_found") return { ...current, view: { kind: "not_found" } };
  if (failure === "forbidden") return { ...current, view: { kind: "forbidden" } };
  const failures = current.failures + 1;
  return {
    ...current,
    failures,
    trouble: current.trouble || failures >= TROUBLE_AFTER,
    unreadable: current.unreadable || failure === "unknown",
  };
}

export function reduce(current: State, event: Event): State {
  // Only the buyer leaves a final view ("Generar otro cobro" or a reload); a late answer cannot.
  if ((event.type === "status" || event.type === "chargeSettled") && isFinal(current.view)) {
    return { ...current, submitting: false };
  }
  switch (event.type) {
    case "status":
      return onStatus(current, event);
    case "statusFailed":
      return onStatusFailed(current, event.failure);
    case "chargeStarted":
      return {
        ...current,
        view: { kind: "preparing" },
        submitting: true,
        lastChannel: event.channel,
        notice: undefined,
        expiresAt: undefined,
        chargeSentAt: event.at,
        holdUntil: undefined,
      };
    case "chargeSettled":
      return onCharge(current, event.outcome);
    case "imageFailed":
      return { ...current, qrBroken: true, checkNow: current.checkNow + 1 };
    case "reloadImage":
      return { ...current, qrRevision: current.qrRevision + 1, qrBroken: false };
    case "checkAgain":
      return { ...current, view: { kind: "loading" }, checkNow: current.checkNow + 1, regenerating: true };
    case "reset":
      return initialState;
  }
}
