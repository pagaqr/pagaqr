import { useCallback, useEffect, useReducer, useRef } from "react";
import { chargeRequest, statusRequest } from "./contract.js";
import { initialState, isFinal, reduce, type State } from "./machine.js";
import { readCharge, readStatus } from "./responses.js";

export const STATUS_TIMEOUT_MS = 10_000;
const BACKOFF_MS = [6_000, 12_000, 15_000] as const;

export interface PaymentOptions {
  readonly enabled: boolean;
  readonly orderId: string;
  readonly orderVersion: number;
  readonly basePath: string;
  readonly pollIntervalMs: number;
  readonly fetch: typeof globalThis.fetch;
  readonly onPaid: (() => void) | undefined;
}

/** What the buyer chose to pay with; the phone only exists for a charge sent to it. */
export type ChargeChoice = { readonly channel: "qr" } | { readonly channel: "push"; readonly phone: string };

export interface PaymentActions {
  pay(choice: ChargeChoice, consentVersion?: string): void;
  imageFailed(revision: number): void;
  reloadImage(): void;
  checkAgain(): void;
}

function backoff(failures: number): number {
  return BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1] ?? BACKOFF_MS[0];
}

/**
 * Reads the payment status in order until the server reports a final state: one read at a
 * time, the next one scheduled after the previous ends, paused while the tab is hidden, and
 * with growing waits after failures. A read that a newer one replaced never changes the view.
 */
export function usePayment(options: PaymentOptions): readonly [State, PaymentActions] {
  const { enabled, orderId, orderVersion, basePath, pollIntervalMs, fetch, onPaid } = options;
  const [state, dispatch] = useReducer(reduce, initialState);
  const stateRef = useRef(state);
  const readNow = useRef<() => void>(() => undefined);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const paidReported = useRef(false);
  const onPaidRef = useRef(onPaid);

  useEffect(() => {
    stateRef.current = state;
    onPaidRef.current = onPaid;
  });

  useEffect(() => {
    if (!enabled) return undefined;
    mounted.current = true;
    paidReported.current = false;
    submitting.current = false;
    dispatch({ type: "reset" });
    stateRef.current = initialState;
    let disposed = false;
    let sequence = 0;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight: AbortController | undefined;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = undefined;
      if (!document.hidden) timer = setTimeout(read, ms);
    };

    function read() {
      clearTimeout(timer);
      timer = undefined;
      inFlight?.abort();
      if (disposed) return;
      const mine = ++sequence;
      const controller = new AbortController();
      inFlight = controller;
      const deadline = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);
      const request = statusRequest(basePath, orderId, controller.signal);
      void fetch(request.url, request.init)
        .then(readStatus)
        .catch(() => ({ type: "statusFailed", failure: "transient" }) as const)
        .then((answer) => {
          clearTimeout(deadline);
          const event = answer.type === "status" ? { ...answer, at: Date.now() } : answer;
          if (disposed || mine !== sequence) return;
          inFlight = undefined;
          const failed = event.type === "statusFailed";
          failures = failed ? failures + 1 : 0;
          const next = reduce(stateRef.current, event);
          stateRef.current = next;
          dispatch(event);
          if (!isFinal(next.view)) schedule(failed ? backoff(failures) : pollIntervalMs);
        });
    }

    const onVisibility = () => {
      if (document.hidden) {
        clearTimeout(timer);
        timer = undefined;
      } else if (!inFlight && !isFinal(stateRef.current.view)) {
        read();
      }
    };

    readNow.current = read;
    document.addEventListener("visibilitychange", onVisibility);
    read();
    return () => {
      disposed = true;
      mounted.current = false;
      clearTimeout(timer);
      inFlight?.abort();
      readNow.current = () => undefined;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, orderId, basePath, pollIntervalMs, fetch]);

  useEffect(() => {
    if (state.checkNow > 0) readNow.current();
  }, [state.checkNow]);

  useEffect(() => {
    const until = state.holdUntil;
    if (until === undefined) return undefined;
    // A hidden tab reads when it shows again, and a final view reads nothing.
    const timer = setTimeout(
      () => {
        if (!document.hidden && !isFinal(stateRef.current.view)) readNow.current();
      },
      Math.max(0, until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [state.holdUntil]);

  useEffect(() => {
    if (state.view.kind !== "paid" || paidReported.current) return;
    paidReported.current = true;
    onPaidRef.current?.();
  }, [state.view.kind]);

  const pay = useCallback(
    (choice: ChargeChoice, consentVersion?: string) => {
      if (submitting.current) return;
      submitting.current = true;
      dispatch({ type: "chargeStarted", channel: choice.channel, at: Date.now() });
      const request = chargeRequest(basePath, { orderId, orderVersion, ...choice }, consentVersion);
      void fetch(request.url, request.init)
        .then(readCharge)
        .catch(() => ({ kind: "ambiguous" }) as const)
        .then((outcome) => {
          submitting.current = false;
          if (mounted.current) dispatch({ type: "chargeSettled", outcome });
        });
    },
    [orderId, orderVersion, basePath, fetch],
  );

  const imageFailed = useCallback((revision: number) => {
    const current = stateRef.current;
    if (revision !== current.qrRevision || current.qrBroken) return;
    dispatch({ type: "imageFailed" });
  }, []);

  const reloadImage = useCallback(() => dispatch({ type: "reloadImage" }), []);
  const checkAgain = useCallback(() => dispatch({ type: "checkAgain" }), []);

  return [state, { pay, imageFailed, reloadImage, checkAgain }] as const;
}
