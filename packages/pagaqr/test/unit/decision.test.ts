import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { decidePayment, type DecisionInput } from "../../src/core/decision.js";

// The reference input of the contract: every case changes exactly one dimension of it.
const PROFILE = { payableTypeByChannel: { qr: "CODI_QR", push: "CODI_PUSH" } } as const;

function baseInput() {
  return {
    attempt: {
      chargeId: "chg-1",
      orderVersion: 3,
      channel: "push" as const,
      expiresAtMs: 1_000_000,
      cancelled: false,
    },
    order: { total: 10000, version: 3, confirmedTransactionId: undefined as string | undefined },
    notice: {
      transactionId: "tx-1",
      chargeId: "chg-1",
      bankAccountId: "ba-1",
      apiKeyId: "key-1",
      amount: "100.00",
    } as Record<string, string> | undefined,
    transaction: {
      transactionId: "tx-1",
      status: "PAID",
      paymentMethod: "CODI",
      payableType: "CODI_PUSH",
      currency: "MXN",
      chargeId: "chg-1",
      bankAccountId: undefined as string | undefined,
      paidAtMs: 999_000,
      amount: "100.00",
      base: "100.00",
      tip: "0",
      fee: "0",
      applicationFee: undefined as string | undefined,
    } as Record<string, unknown> | undefined,
    store: { bankAccountId: "ba-1", apiKeyId: "key-1" },
  };
}

type Input = ReturnType<typeof baseInput>;

/** Decides on the reference input after changing what `change` changes. */
function decide(change: (input: Input) => void = () => {}) {
  const input = baseInput();
  change(input);
  return decidePayment(input as unknown as DecisionInput, PROFILE);
}
const incident = (reason: string) => ({ kind: "incident", reason, transactionId: "tx-1" });
const tx = (i: Input) => i.transaction as Record<string, unknown>;
const notice = (i: Input) => i.notice as Record<string, string>;

describe("decision", () => {
  test("confirms the reference payment", () => {
    expect(decide()).toEqual({ kind: "confirm", transactionId: "tx-1", amount: 10000, alerts: [] });
  });

  test("a payment that matches no reserved attempt is an incident", () => {
    expect(decide((i) => delete (i as Partial<Input>).attempt)).toEqual(incident("unknown_attempt"));
    expect(decide((i) => (tx(i)["chargeId"] = "chg-2"))).toEqual(incident("unknown_attempt"));
    expect(decide((i) => (notice(i)["chargeId"] = "chg-2"))).toEqual(incident("unknown_attempt"));
    expect(decide((i) => (notice(i)["transactionId"] = "tx-2"))).toEqual(incident("unknown_attempt"));
  });

  test("the account and the key come from the signed notice, or from the query by account", () => {
    expect(decide((i) => (notice(i)["bankAccountId"] = "ba-2"))).toEqual(incident("account_mismatch"));
    expect(decide((i) => (notice(i)["apiKeyId"] = "key-2"))).toEqual(incident("account_mismatch"));
    const withoutNotice = (bankAccountId: string | undefined) => (i: Input) => {
      i.notice = undefined;
      tx(i)["bankAccountId"] = bankAccountId;
    };
    expect(decide(withoutNotice("ba-1"))).toMatchObject({ kind: "confirm" });
    expect(decide(withoutNotice("ba-2"))).toEqual(incident("account_mismatch"));
    expect(decide(withoutNotice(undefined))).toEqual({
      kind: "pending",
      reason: "awaiting_verifiable_evidence",
    });
  });

  test("only a CoDi payment in pesos of the channel's payable type can confirm", () => {
    expect(decide((i) => (tx(i)["currency"] = "USD"))).toEqual(incident("unexpected_transaction_kind"));
    expect(decide((i) => (tx(i)["paymentMethod"] = "CARD"))).toEqual(incident("unexpected_transaction_kind"));
    expect(decide((i) => (tx(i)["payableType"] = "CODI_QR"))).toEqual(
      incident("unexpected_transaction_kind"),
    );
    expect(
      decide((i) => {
        i.attempt.channel = "qr" as never;
        tx(i)["payableType"] = "CODI_QR";
      }),
    ).toMatchObject({ kind: "confirm" });
  });

  test("a second genuine payment for a confirmed order is a duplicate, and a redelivery is not", () => {
    expect(decide((i) => (i.order.confirmedTransactionId = "tx-0"))).toEqual(incident("duplicate_payment"));
    expect(decide((i) => (i.order.confirmedTransactionId = "tx-1"))).toEqual({
      kind: "confirm",
      transactionId: "tx-1",
      amount: 10000,
      alerts: [],
    });
  });

  test("a payment on an attempt of an older order version is an incident", () => {
    expect(decide((i) => (i.order.version = 4))).toEqual(incident("stale_order_version"));
    expect(decide((i) => (i.attempt.orderVersion = 2))).toEqual(incident("stale_order_version"));
  });

  test("a payment after the attempt expired, or on a cancelled attempt, is late", () => {
    expect(decide((i) => (tx(i)["paidAtMs"] = 1_000_000))).toMatchObject({ kind: "confirm" });
    expect(decide((i) => (tx(i)["paidAtMs"] = 1_000_001))).toEqual(incident("late_payment"));
    expect(decide((i) => (i.attempt.cancelled = true))).toEqual(incident("late_payment"));
  });

  test("every amount literal must be exact, and amount never stands in for a missing base", () => {
    expect(decide((i) => (tx(i)["amount"] = "100.001"))).toEqual(incident("inexact_amount"));
    expect(decide((i) => (tx(i)["fee"] = "0.001"))).toEqual(incident("inexact_amount"));
    expect(decide((i) => (tx(i)["applicationFee"] = "abc"))).toEqual(incident("inexact_amount"));
    expect(decide((i) => (notice(i)["amount"] = "1e999999999"))).toEqual(incident("inexact_amount"));
    expect(decide((i) => (tx(i)["base"] = undefined))).toEqual(incident("breakdown_missing"));
  });

  test("the signed notice and the authenticated query must report the same amount", () => {
    expect(decide((i) => (notice(i)["amount"] = "99.99"))).toEqual(incident("notice_and_query_mismatch"));
    expect(decide((i) => (notice(i)["amount"] = "100"))).toMatchObject({ kind: "confirm" });
  });

  test("amount must be exactly base plus tip plus fee", () => {
    expect(
      decide((i) => {
        tx(i)["amount"] = "100.01";
        notice(i)["amount"] = "100.01";
      }),
    ).toEqual(incident("inconsistent_breakdown"));
  });

  const paying = (literal: string) => (i: Input) => {
    tx(i)["base"] = literal;
    tx(i)["amount"] = literal;
    notice(i)["amount"] = literal;
  };

  test("the base is compared with the order total to the cent", () => {
    expect(decide(paying("99.99"))).toEqual(incident("amount_short"));
    expect(decide(paying("100.01"))).toEqual(incident("amount_excess"));
    expect(decide(paying("100.00"))).toMatchObject({ kind: "confirm" });
  });

  // Breaks with: comparing amount with the order total instead of base.
  test("an unexpected fee never hides a short base", () => {
    expect(
      decide((i) => {
        tx(i)["base"] = "99.00";
        tx(i)["fee"] = "1.00";
      }),
    ).toEqual(incident("amount_short"));
  });

  test("a tip or a fee charged to the payer is an incident, and absent ones are zero", () => {
    const charging = (field: "tip" | "fee", literal: string, total: string) => (i: Input) => {
      tx(i)[field] = literal;
      tx(i)["amount"] = total;
      notice(i)["amount"] = total;
    };
    expect(decide(charging("fee", "2.50", "102.50"))).toEqual(incident("unexpected_fee_or_tip"));
    expect(decide(charging("tip", "1.00", "101.00"))).toEqual(incident("unexpected_fee_or_tip"));
    expect(
      decide((i) => {
        tx(i)["tip"] = undefined;
        tx(i)["fee"] = undefined;
      }),
    ).toMatchObject({ kind: "confirm" });
  });

  test("a fee withheld from the store confirms and raises an alert", () => {
    expect(decide((i) => (tx(i)["applicationFee"] = "0.30"))).toEqual({
      kind: "confirm",
      transactionId: "tx-1",
      amount: 10000,
      alerts: ["application_fee_charged"],
    });
    expect(decide((i) => (tx(i)["applicationFee"] = "0"))).toMatchObject({ kind: "confirm", alerts: [] });
  });

  test("changing one dimension of a confirmed payment never confirms", () => {
    const differentText = (original: string) => fc.string({ minLength: 1 }).filter((s) => s !== original);
    const differentCents = fc
      .integer({ min: 0, max: 10_000_000 })
      .filter((c) => c !== 10000)
      .map((c) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, "0")}`);
    const nonZeroCents = fc
      .integer({ min: 1, max: 10_000 })
      .map((c) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, "0")}`);
    const alterations = fc.oneof(
      differentText("ba-1").map((v) => (i: Input) => (notice(i)["bankAccountId"] = v)),
      differentText("key-1").map((v) => (i: Input) => (notice(i)["apiKeyId"] = v)),
      differentText("chg-1").map((v) => (i: Input) => (tx(i)["chargeId"] = v)),
      differentText("MXN").map((v) => (i: Input) => (tx(i)["currency"] = v)),
      differentText("CODI").map((v) => (i: Input) => (tx(i)["paymentMethod"] = v)),
      differentText("CODI_PUSH").map((v) => (i: Input) => (tx(i)["payableType"] = v)),
      fc
        .integer()
        .filter((v) => v !== 3)
        .map((v) => (i: Input) => (i.order.version = v)),
      differentCents.map((v) => (i: Input) => (tx(i)["base"] = v)),
      differentCents.map((v) => (i: Input) => (tx(i)["amount"] = v)),
      differentCents.map((v) => (i: Input) => (notice(i)["amount"] = v)),
      nonZeroCents.map((v) => (i: Input) => (tx(i)["tip"] = v)),
      nonZeroCents.map((v) => (i: Input) => (tx(i)["fee"] = v)),
    );
    fc.assert(
      fc.property(alterations, (alter) => {
        expect(decide(alter).kind).not.toBe("confirm");
      }),
      { numRuns: 500 },
    );
  });

  // Breaks with: evaluating the amount rules before the correspondence rules.
  test("an account mismatch is reported before any amount rule", () => {
    expect(
      decide((i) => {
        notice(i)["bankAccountId"] = "ba-2";
        paying("99.99")(i);
      }),
    ).toEqual(incident("account_mismatch"));
    expect(
      decide((i) => {
        i.order.confirmedTransactionId = "tx-0";
        paying("99.99")(i);
      }),
    ).toEqual(incident("duplicate_payment"));
    expect(
      decide((i) => {
        notice(i)["amount"] = "99.99";
        tx(i)["amount"] = "100.01";
      }),
    ).toEqual(incident("notice_and_query_mismatch"));
    expect(
      decide((i) => {
        tx(i)["base"] = "99.00";
        tx(i)["fee"] = "1.00";
      }),
    ).toEqual(incident("amount_short"));
  });

  test("a pending transaction is never an incident, whatever else is wrong", () => {
    expect(
      decide((i) => {
        tx(i)["status"] = "PENDING";
        notice(i)["bankAccountId"] = "ba-2";
        paying("1.00")(i);
      }),
    ).toEqual({ kind: "pending", reason: "transaction_not_paid" });
  });

  // Review of the decision: values a careless shell could pass must fail closed, never confirm.
  test("a payment time that is missing or not a number never counts as on time", () => {
    expect(decide((i) => (tx(i)["paidAtMs"] = Number.NaN))).toEqual({
      kind: "pending",
      reason: "awaiting_verifiable_evidence",
    });
    expect(decide((i) => delete tx(i)["paidAtMs"])).toEqual({
      kind: "pending",
      reason: "awaiting_verifiable_evidence",
    });
    expect(decide((i) => (i.attempt.expiresAtMs = Number.NaN))).toEqual(incident("late_payment"));
  });

  test("an order total that is not a safe whole number of cents never confirms", () => {
    expect(decide((i) => (i.order.total = Number.NaN))).toEqual(incident("invalid_order_total"));
    expect(decide((i) => (i.order.total = 1998.9999999999998))).toEqual(incident("invalid_order_total"));
    expect(decide((i) => (i.order.total = -1))).toEqual(incident("invalid_order_total"));
  });

  test("missing identifiers on both sides are never taken as a match", () => {
    expect(
      decide((i) => {
        i.attempt.chargeId = "";
        tx(i)["chargeId"] = "";
        notice(i)["chargeId"] = "";
      }),
    ).toEqual(incident("unknown_attempt"));
    expect(
      decide((i) => {
        notice(i)["transactionId"] = undefined as never;
        tx(i)["transactionId"] = undefined;
      }),
    ).toMatchObject({ kind: "incident", reason: "unknown_attempt" });
    const withoutPushType = { payableTypeByChannel: { qr: "CODI_QR" } } as unknown as typeof PROFILE;
    const input = baseInput();
    (input.transaction as Record<string, unknown>)["payableType"] = undefined;
    expect(decidePayment(input as unknown as DecisionInput, withoutPushType)).toEqual(
      incident("unexpected_transaction_kind"),
    );
  });

  test("an order with no confirming transaction recorded as null is not confirmed", () => {
    expect(decide((i) => (i.order.confirmedTransactionId = null as never))).toMatchObject({
      kind: "confirm",
    });
    expect(decide((i) => (i.order.confirmedTransactionId = ""))).toMatchObject({ kind: "confirm" });
  });

  test("each neighbouring pair of rules keeps its order", () => {
    expect(
      decide((i) => {
        tx(i)["chargeId"] = "chg-2";
        notice(i)["bankAccountId"] = "ba-2";
      }),
    ).toEqual(incident("unknown_attempt"));
    expect(
      decide((i) => {
        tx(i)["currency"] = "USD";
        i.order.confirmedTransactionId = "tx-0";
      }),
    ).toEqual(incident("unexpected_transaction_kind"));
    expect(
      decide((i) => {
        i.order.confirmedTransactionId = "tx-0";
        i.order.version = 4;
      }),
    ).toEqual(incident("duplicate_payment"));
    expect(
      decide((i) => {
        i.order.version = 4;
        tx(i)["paidAtMs"] = 1_000_001;
      }),
    ).toEqual(incident("stale_order_version"));
    expect(
      decide((i) => {
        tx(i)["paidAtMs"] = 1_000_001;
        tx(i)["amount"] = "100.001";
      }),
    ).toEqual(incident("late_payment"));
    expect(
      decide((i) => {
        tx(i)["amount"] = "100.001";
        tx(i)["base"] = undefined;
      }),
    ).toEqual(incident("inexact_amount"));
    expect(
      decide((i) => {
        tx(i)["base"] = undefined;
        notice(i)["amount"] = "99.99";
      }),
    ).toEqual(incident("breakdown_missing"));
  });

  // Breaks with: evaluating the order total anywhere but right before base is compared with it.
  test("the order total is checked right after the breakdown and before the base comparison", () => {
    expect(
      decide((i) => {
        i.order.total = Number.NaN;
        tx(i)["amount"] = "100.01";
        notice(i)["amount"] = "100.01";
      }),
    ).toEqual(incident("inconsistent_breakdown"));
    expect(
      decide((i) => {
        i.order.total = Number.NaN;
        paying("99.99")(i);
      }),
    ).toEqual(incident("invalid_order_total"));
  });

  test("decides pending while the gateway has no paid transaction to show", () => {
    expect(decide((i) => (i.transaction = undefined))).toEqual({
      kind: "pending",
      reason: "awaiting_verifiable_evidence",
    });
    for (const status of ["PENDING", "FAILED", "FOO", "paid"]) {
      expect(
        decide((i) => (tx(i)["status"] = status)),
        status,
      ).toEqual({ kind: "pending", reason: "transaction_not_paid" });
    }
  });

  test("the acceptance contract for the payment decision holds", async () => {
    const { decidePayment } = await import("../../src/core/decision.js");
    const decide = (change: (input: Input) => void) => {
      const input = baseInput();
      change(input);
      return decidePayment(input as never, PROFILE);
    };
    const incident = (reason: string) => ({ kind: "incident", reason, transactionId: "tx-1" });

    expect(decide(() => {})).toEqual({ kind: "confirm", transactionId: "tx-1", amount: 10000, alerts: [] });
    expect(decide((i) => (i.transaction = undefined))).toEqual({
      kind: "pending",
      reason: "awaiting_verifiable_evidence",
    });
    for (const status of ["PENDING", "FAILED", "FOO"]) {
      expect(decide((i) => (i.transaction!["status"] = status))).toEqual({
        kind: "pending",
        reason: "transaction_not_paid",
      });
    }
    expect(decide((i) => delete (i as Partial<Input>).attempt)).toEqual(incident("unknown_attempt"));
    expect(decide((i) => (i.transaction!["chargeId"] = "chg-2"))).toEqual(incident("unknown_attempt"));
    expect(decide((i) => (i.notice!["bankAccountId"] = "ba-2"))).toEqual(incident("account_mismatch"));
    expect(decide((i) => (i.notice!["apiKeyId"] = "key-2"))).toEqual(incident("account_mismatch"));
    expect(
      decide((i) => {
        i.notice = undefined;
        i.transaction!["bankAccountId"] = "ba-1";
      }),
    ).toEqual({ kind: "confirm", transactionId: "tx-1", amount: 10000, alerts: [] });
    expect(decide((i) => (i.notice = undefined))).toEqual({
      kind: "pending",
      reason: "awaiting_verifiable_evidence",
    });
    expect(decide((i) => (i.transaction!["currency"] = "USD"))).toEqual(
      incident("unexpected_transaction_kind"),
    );
    expect(decide((i) => (i.transaction!["paymentMethod"] = "CARD"))).toEqual(
      incident("unexpected_transaction_kind"),
    );
    expect(decide((i) => (i.transaction!["payableType"] = "CODI_QR"))).toEqual(
      incident("unexpected_transaction_kind"),
    );
    expect(decide((i) => (i.order.version = 4))).toEqual(incident("stale_order_version"));
    expect(decide((i) => (i.transaction!["paidAtMs"] = 1_000_001))).toEqual(incident("late_payment"));
    expect(decide((i) => (i.transaction!["paidAtMs"] = 1_000_000))).toMatchObject({ kind: "confirm" });
    expect(decide((i) => (i.attempt.cancelled = true))).toEqual(incident("late_payment"));
    expect(decide((i) => (i.order.confirmedTransactionId = "tx-1"))).toMatchObject({ kind: "confirm" });
    expect(decide((i) => (i.order.confirmedTransactionId = "tx-0"))).toEqual(incident("duplicate_payment"));
    expect(decide((i) => (i.transaction!["amount"] = "100.001"))).toEqual(incident("inexact_amount"));
    expect(decide((i) => (i.transaction!["base"] = undefined))).toEqual(incident("breakdown_missing"));
    expect(decide((i) => (i.notice!["amount"] = "99.99"))).toEqual(incident("notice_and_query_mismatch"));
    expect(
      decide((i) => {
        i.transaction!["amount"] = "100.01";
        i.notice!["amount"] = "100.01";
      }),
    ).toEqual(incident("inconsistent_breakdown"));
    const shortBase = (i: Input) => {
      i.transaction!["base"] = "99.99";
      i.transaction!["amount"] = "99.99";
      i.notice!["amount"] = "99.99";
    };
    expect(decide(shortBase)).toEqual(incident("amount_short"));
    expect(
      decide((i) => {
        i.transaction!["base"] = "100.01";
        i.transaction!["amount"] = "100.01";
        i.notice!["amount"] = "100.01";
      }),
    ).toEqual(incident("amount_excess"));
    expect(
      decide((i) => {
        i.transaction!["base"] = "99.00";
        i.transaction!["fee"] = "1.00";
      }),
    ).toEqual(incident("amount_short"));
    expect(
      decide((i) => {
        i.transaction!["fee"] = "2.50";
        i.transaction!["amount"] = "102.50";
        i.notice!["amount"] = "102.50";
      }),
    ).toEqual(incident("unexpected_fee_or_tip"));
    expect(
      decide((i) => {
        i.transaction!["tip"] = "1.00";
        i.transaction!["amount"] = "101.00";
        i.notice!["amount"] = "101.00";
      }),
    ).toEqual(incident("unexpected_fee_or_tip"));
    expect(
      decide((i) => {
        i.transaction!["tip"] = undefined;
        i.transaction!["fee"] = undefined;
      }),
    ).toMatchObject({ kind: "confirm" });
    expect(decide((i) => (i.transaction!["applicationFee"] = "0.30"))).toEqual({
      kind: "confirm",
      transactionId: "tx-1",
      amount: 10000,
      alerts: ["application_fee_charged"],
    });
    expect(decide((i) => (i.transaction!["applicationFee"] = "0"))).toMatchObject({ alerts: [] });

    // The fixed order of reasons.
    expect(
      decide((i) => {
        i.transaction!["status"] = "PENDING";
        i.notice!["bankAccountId"] = "ba-2";
      }),
    ).toEqual({ kind: "pending", reason: "transaction_not_paid" });
    expect(
      decide((i) => {
        i.notice!["bankAccountId"] = "ba-2";
        shortBase(i);
      }),
    ).toEqual(incident("account_mismatch"));
    expect(
      decide((i) => {
        i.order.confirmedTransactionId = "tx-0";
        shortBase(i);
      }),
    ).toEqual(incident("duplicate_payment"));
    expect(
      decide((i) => {
        i.notice!["amount"] = "99.99";
        i.transaction!["amount"] = "100.01";
      }),
    ).toEqual(incident("notice_and_query_mismatch"));
  });
});
