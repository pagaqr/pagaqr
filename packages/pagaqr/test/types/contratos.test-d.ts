import { describe, expectTypeOf, test } from "vitest";
import {
  assertNever,
  centavosSinValidar,
  type Centavos,
  type PaymentDecision,
  type PaymentState,
  type PersistencePort,
} from "../../src/index.js";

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
      | "reserveCharge"
      | "recordEventOnce"
      | "confirmIfPending"
      | "recordIncident"
      | "findAttempt"
      | "countPushWithinWindow"
    >();
  });

  test("an incident decision always carries its reason", () => {
    // @ts-expect-error an incident without a reason is not a valid decision
    const incident: PaymentDecision = { kind: "incident" };
    expectTypeOf(incident.kind).toEqualTypeOf<"confirm" | "incident" | "pending">();
  });
});
