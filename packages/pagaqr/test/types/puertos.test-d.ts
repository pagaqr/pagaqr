import { expectTypeOf, test } from "vitest";
import type {
  ChargeAttempt,
  ConfigPort,
  NoticeVerifierPort,
  PagaqrConfig,
  PaymentGatewayPort,
  PaymentState,
  PersistencePort,
} from "../../src/index.js";

test("the closed ports have the shape the adapters implement", () => {
  // Configuration: what the core validates, plus the key, kept apart from it.
  expectTypeOf<keyof ConfigPort>().toEqualTypeOf<"config" | "apiKey" | "apiKeyId">();
  expectTypeOf<ConfigPort["config"]>().toEqualTypeOf<PagaqrConfig>();

  // An attempt can be cancelled, and the lifecycle knows it.
  expectTypeOf<ChargeAttempt["cancelled"]>().toEqualTypeOf<boolean>();
  expectTypeOf<ChargeAttempt["chargeId"]>().toEqualTypeOf<string | null>();
  expectTypeOf<"cancelled">().toMatchTypeOf<PaymentState>();

  // Persistence: only complete atomic operations; no counter to read and then decide on.
  expectTypeOf<PersistencePort>().not.toHaveProperty("countPushWithinWindow");
  expectTypeOf<PersistencePort>().toHaveProperty("reserveCharge");
  expectTypeOf<PersistencePort>().toHaveProperty("recordChargeIssued");
  expectTypeOf<PersistencePort>().toHaveProperty("recordChargeUncertain");
  expectTypeOf<PersistencePort>().toHaveProperty("recordChargeFailed");
  expectTypeOf<PersistencePort>().toHaveProperty("findAttempt");
  expectTypeOf<PersistencePort>().toHaveProperty("listAttemptsToReconcile");
  expectTypeOf<PersistencePort>().toHaveProperty("applyNotice");
  expectTypeOf<PersistencePort>().toHaveProperty("applyReconciliation");
  expectTypeOf<PersistencePort>().toHaveProperty("confirmedTransactionId");
  expectTypeOf<PersistencePort>().toHaveProperty("takeFulfillmentOrders");

  // Gateway: the queries the reconciler and the startup checks use, and its own vocabulary.
  expectTypeOf<PaymentGatewayPort>().toHaveProperty("profile");
  expectTypeOf<PaymentGatewayPort>().toHaveProperty("parseNotice");
  expectTypeOf<PaymentGatewayPort>().toHaveProperty("listAccountTransactions");
  expectTypeOf<PaymentGatewayPort>().toHaveProperty("getBankAccount");

  // Signature verification is a port: the orchestration never imports an adapter.
  expectTypeOf<NoticeVerifierPort>().toBeFunction();
});
