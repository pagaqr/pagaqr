import { describe, expectTypeOf, test } from "vitest";
import {
  assertNever,
  centavosSinValidar,
  type Centavos,
  type PaymentDecision,
  type PaymentState,
  type PersistencePort,
} from "../../src/index.js";
import type { TransactionEvidence } from "../../src/core/decision.js";
import * as entry from "../../src/index.js";

describe("shared contracts", () => {
  test("Centavos does not accept a raw number", () => {
    // @ts-expect-error a raw number is not Centavos: it must go through a validated constructor
    const raw: Centavos = 100;
    expectTypeOf(raw).toEqualTypeOf<Centavos>();
    expectTypeOf(centavosSinValidar(100)).toEqualTypeOf<Centavos>();
  });

  test("PaymentState is a closed union checked for exhaustiveness", () => {
    const describeState = (state: PaymentState): string => {
      switch (state) {
        case "pending":
        case "charge_issued":
        case "charge_uncertain":
        case "paid":
        case "fulfillment_queued":
        case "expired":
        case "cancelled":
          return state;
        default:
          return assertNever(state);
      }
    };
    expectTypeOf(describeState).returns.toEqualTypeOf<string>();

    // Breaks with: assertNever accepting any value (`value: unknown`) lets a missing state compile.
    const forgetsExpired = (state: PaymentState): string => {
      switch (state) {
        case "pending":
        case "charge_issued":
        case "charge_uncertain":
        case "paid":
        case "fulfillment_queued":
        case "cancelled":
          return state;
        default:
          // @ts-expect-error a state without its case ("expired") reaches assertNever and does not compile
          return assertNever(state);
      }
    };
    expectTypeOf(forgetsExpired).returns.toEqualTypeOf<string>();
  });

  test("the persistence port only exposes atomic operations", () => {
    expectTypeOf<keyof PersistencePort>().toEqualTypeOf<
      | "getOrderTimeline"
      | "recordNoticeReceipt"
      | "listRecentConfirmations"
      | "reserveCharge"
      | "recordChargeIssued"
      | "recordChargeUncertain"
      | "recordChargeFailed"
      | "findAttempt"
      | "recordNotice"
      | "acknowledgeFulfillment"
      | "listAttemptsToReconcile"
      | "confirmedTransactionId"
      | "applyNotice"
      | "applyReconciliation"
      | "takeFulfillmentOrders"
      | "listIncidents"
      | "resolveIncident"
    >();
  });

  // Breaks with: typing the amounts of TransactionEvidence as number.
  test("the decision input does not accept raw numbers as amounts", () => {
    const evidence: TransactionEvidence = {
      transactionId: "tx-1",
      status: "PAID",
      paymentMethod: "CODI",
      payableType: "CODI_PUSH",
      currency: "MXN",
      chargeId: "chg-1",
      paidAtMs: 0,
      // @ts-expect-error amounts arrive as the literal of the JSON number, never as a number
      amount: 100,
    };
    expectTypeOf(evidence.amount).toEqualTypeOf<string>();
  });

  test("an incident decision always carries its reason", () => {
    // @ts-expect-error an incident without a reason is not a valid decision
    const incident: PaymentDecision = { kind: "incident" };
    expectTypeOf(incident.kind).toEqualTypeOf<"confirm" | "incident" | "pending">();
  });
});

// Phase 5 acceptance: the public surface of the core, enforced by the compiler.
describe("the public core contracts", () => {
  test("the core functions are exported from the package entry", () => {
    expectTypeOf(entry.parseCentavosLiteral).toBeFunction();
    expectTypeOf(entry.centavos).toBeFunction();
    expectTypeOf(entry.nextPaymentState).toBeFunction();
    expectTypeOf(entry.decidePayment).toBeFunction();
    expectTypeOf(entry.validateConfig).toBeFunction();
    expectTypeOf<entry.DecisionInput>().toHaveProperty("transaction");
    expectTypeOf<entry.GatewayProfile>().toHaveProperty("officialBaseUrl");
  });

  // Breaks with: parseCentavosLiteral returning Centavos | undefined instead of a discriminated result.
  test("an amount result must be checked before its value is read", () => {
    const result = entry.parseCentavosLiteral("1.00");
    // @ts-expect-error the value only exists once ok has been checked
    void result.value;
    if (result.ok) expectTypeOf(result.value).toEqualTypeOf<entry.Centavos>();
  });

  test("the reasons and the violation codes are closed unions", () => {
    const describeReason = (reason: entry.IncidentReason): string => {
      switch (reason) {
        case "amount_short":
        case "amount_excess":
        case "unexpected_fee_or_tip":
        case "inconsistent_breakdown":
        case "notice_and_query_mismatch":
        case "duplicate_payment":
        case "late_payment":
        case "unknown_attempt":
        case "account_mismatch":
        case "unexpected_transaction_kind":
        case "stale_order_version":
        case "inexact_amount":
          return reason;
        default:
          // @ts-expect-error breakdown_missing has no case, so it reaches assertNever
          return entry.assertNever(reason);
      }
    };
    expectTypeOf(describeReason).returns.toEqualTypeOf<string>();
    const describeCode = (code: entry.ConfigViolationCode): string => {
      switch (code) {
        case "unknown_key":
        case "no_webhook_secret":
        case "invalid_webhook_secret":
        case "test_secret_in_production":
        case "unofficial_gateway_url":
        case "missing_bank_account":
        case "invalid_clabe":
        case "clabe_not_approved":
        case "test_clabe_in_production":
          return code;
        default:
          // @ts-expect-error expiration_too_short has no case, so it reaches assertNever
          return entry.assertNever(code);
      }
    };
    expectTypeOf(describeCode).returns.toEqualTypeOf<string>();
  });
});

// Review of the contracts: a closed union compiles in a complete switch, so widening it to string breaks
// this test; and no amount of the decision input, in the query or in the notice, accepts a number.
describe("the closed contracts of the decision", () => {
  test("a complete switch over every reason and every violation code compiles", () => {
    const reason = (r: entry.IncidentReason): string => {
      switch (r) {
        case "amount_short":
        case "amount_excess":
        case "unexpected_fee_or_tip":
        case "inconsistent_breakdown":
        case "notice_and_query_mismatch":
        case "duplicate_payment":
        case "late_payment":
        case "unknown_attempt":
        case "account_mismatch":
        case "unexpected_transaction_kind":
        case "stale_order_version":
        case "inexact_amount":
        case "breakdown_missing":
        case "invalid_order_total":
          return r;
        default:
          return entry.assertNever(r);
      }
    };
    const code = (c: entry.ConfigViolationCode): string => {
      switch (c) {
        case "unknown_key":
        case "invalid_environment":
        case "no_webhook_secret":
        case "invalid_webhook_secret":
        case "test_secret_in_production":
        case "unofficial_gateway_url":
        case "missing_bank_account":
        case "invalid_clabe":
        case "clabe_not_approved":
        case "test_clabe_in_production":
        case "expiration_too_short":
          return c;
        default:
          return entry.assertNever(c);
      }
    };
    expectTypeOf(reason).returns.toEqualTypeOf<string>();
    expectTypeOf(code).returns.toEqualTypeOf<string>();
  });

  test("no amount of the decision input accepts a raw number", () => {
    expectTypeOf<entry.TransactionEvidence["base"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<entry.TransactionEvidence["tip"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<entry.TransactionEvidence["fee"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<entry.TransactionEvidence["applicationFee"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<entry.VerifiedNotice["amount"]>().toEqualTypeOf<string>();
  });
});
