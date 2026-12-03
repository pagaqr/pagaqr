import type { PaymentState } from "pagaqr";
import { expectTypeOf, test } from "vitest";
import type { CheckoutPaymentState } from "../../src/contract.js";

test("mirrors every payment state of the SDK", () => {
  expectTypeOf<CheckoutPaymentState>().toEqualTypeOf<PaymentState>();
});
