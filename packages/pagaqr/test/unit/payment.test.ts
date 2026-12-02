import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { nextPaymentState, type PaymentState } from "../../src/core/payment.js";

describe("payment state", () => {
  test("allows only forward transitions", () => {
    const allowed: Array<[PaymentState, PaymentState]> = [
      ["pending", "charge_issued"],
      ["pending", "charge_uncertain"],
      ["pending", "expired"],
      ["charge_uncertain", "charge_issued"],
      ["charge_uncertain", "paid"],
      ["charge_uncertain", "expired"],
      ["charge_issued", "paid"],
      ["charge_issued", "expired"],
      ["paid", "fulfillment_queued"],
      ["pending", "cancelled"],
      ["charge_uncertain", "cancelled"],
      ["charge_issued", "cancelled"],
    ];
    for (const [from, to] of allowed) {
      expect(nextPaymentState(from, to), `${from} → ${to}`).toEqual({ ok: true, value: to });
    }
    expect(nextPaymentState("pending", "paid")).toEqual({ ok: false, reason: "not_allowed" });
    expect(nextPaymentState("pending", "fulfillment_queued")).toEqual({ ok: false, reason: "not_allowed" });
    expect(nextPaymentState("paid", "expired")).toEqual({ ok: false, reason: "not_allowed" });
  });

  test("rejects going backwards or staying in place", () => {
    expect(nextPaymentState("paid", "pending")).toEqual({ ok: false, reason: "backwards" });
    expect(nextPaymentState("charge_issued", "pending")).toEqual({ ok: false, reason: "backwards" });
    expect(nextPaymentState("paid", "charge_issued")).toEqual({ ok: false, reason: "backwards" });
    expect(nextPaymentState("charge_issued", "charge_uncertain")).toEqual({ ok: false, reason: "backwards" });
    expect(nextPaymentState("pending", "pending")).toEqual({ ok: false, reason: "no_change" });
    expect(nextPaymentState("paid", "paid")).toEqual({ ok: false, reason: "no_change" });
  });

  // Every one of the 49 pairs against an explicit oracle, so a transition added to the table
  // (for example charge_issued → fulfillment_queued, skipping paid) cannot go unnoticed.
  test("every pair of states gets the reason the lifecycle gives", () => {
    const S = [
      "pending",
      "charge_uncertain",
      "charge_issued",
      "paid",
      "fulfillment_queued",
      "expired",
      "cancelled",
    ] as const;
    const oracle: Record<(typeof S)[number], string[]> = {
      // to:      pending       uncertain      issued         paid           fulfillment    expired        cancelled
      pending: ["no_change", "ok", "ok", "not_allowed", "not_allowed", "ok", "ok"],
      charge_uncertain: ["backwards", "no_change", "ok", "ok", "not_allowed", "ok", "ok"],
      charge_issued: ["backwards", "backwards", "no_change", "ok", "not_allowed", "ok", "ok"],
      paid: ["backwards", "backwards", "backwards", "no_change", "ok", "not_allowed", "not_allowed"],
      fulfillment_queued: [
        "terminal",
        "terminal",
        "terminal",
        "terminal",
        "terminal",
        "terminal",
        "terminal",
      ],
      expired: ["terminal", "terminal", "terminal", "terminal", "terminal", "terminal", "terminal"],
      cancelled: ["terminal", "terminal", "terminal", "terminal", "terminal", "terminal", "terminal"],
    };
    for (const from of S) {
      S.forEach((to, index) => {
        const result = nextPaymentState(from, to);
        expect(result.ok ? "ok" : result.reason, `${from} → ${to}`).toBe(oracle[from][index]);
      });
    }
  });

  test("every allowed transition respects the partial order", () => {
    const states = [
      "pending",
      "charge_uncertain",
      "charge_issued",
      "paid",
      "fulfillment_queued",
      "expired",
      "cancelled",
    ] as const satisfies readonly PaymentState[];
    const rank = (s: PaymentState) => states.indexOf(s);
    fc.assert(
      fc.property(fc.constantFrom(...states), fc.constantFrom(...states), (from, to) => {
        const result = nextPaymentState(from, to);
        if (result.ok) {
          expect(from === "fulfillment_queued" || from === "expired" || from === "cancelled").toBe(false);
          expect(rank(to)).toBeGreaterThan(rank(from));
        }
      }),
      { numRuns: 200 },
    );
  });

  // Breaks with: allowing expired → paid (a late payment silently confirming an expired attempt).
  test("a terminal state has no way out", () => {
    for (const to of [
      "pending",
      "charge_issued",
      "charge_uncertain",
      "paid",
      "fulfillment_queued",
    ] as const) {
      expect(nextPaymentState("expired", to), `expired → ${to}`).toEqual({ ok: false, reason: "terminal" });
    }
    for (const to of ["pending", "charge_issued", "charge_uncertain", "paid", "expired"] as const) {
      expect(nextPaymentState("fulfillment_queued", to), `fulfillment_queued → ${to}`).toEqual({
        ok: false,
        reason: "terminal",
      });
    }
  });

  test("the acceptance contract for transitions holds", async () => {
    const { nextPaymentState } = await import("../../src/core/payment.js");

    const allowed: Array<[string, string]> = [
      ["pending", "charge_issued"],
      ["pending", "charge_uncertain"],
      ["pending", "expired"],
      ["charge_uncertain", "charge_issued"],
      ["charge_uncertain", "paid"],
      ["charge_uncertain", "expired"],
      ["charge_issued", "paid"],
      ["charge_issued", "expired"],
      ["paid", "fulfillment_queued"],
    ];
    for (const [from, to] of allowed) {
      expect(nextPaymentState(from as never, to as never), `${from} → ${to}`).toEqual({
        ok: true,
        value: to,
      });
    }
    expect(nextPaymentState("paid", "pending")).toEqual({ ok: false, reason: "backwards" });
    expect(nextPaymentState("charge_issued", "pending")).toEqual({ ok: false, reason: "backwards" });
    expect(nextPaymentState("fulfillment_queued", "paid")).toEqual({ ok: false, reason: "terminal" });
    expect(nextPaymentState("expired", "paid")).toEqual({ ok: false, reason: "terminal" });
    expect(nextPaymentState("pending", "pending")).toEqual({ ok: false, reason: "no_change" });
  });
});
