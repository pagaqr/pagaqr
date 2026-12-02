import { describe, expect, test } from "vitest";
import { toEvidence } from "../../src/app/evidence.js";
import { centavosSinValidar, decidePayment, type DecisionInput } from "../../src/index.js";
import type { GatewayTransaction } from "../../src/ports/outbound.js";

const paid: GatewayTransaction = {
  transactionId: "tx-1",
  status: "PAID",
  paymentMethod: "CODI",
  payableType: "API_CODI_QR",
  currency: "MXN",
  amount: "150.00",
  base: "150.00",
  tip: "0",
  fee: "0",
  chargeId: "chg-1",
  paidAt: new Date(1_700_000_000_000),
};

function decide(transaction: GatewayTransaction) {
  const input: DecisionInput = {
    attempt: {
      chargeId: "chg-1",
      orderVersion: 1,
      channel: "qr",
      expiresAtMs: 1_800_000_000_000,
      cancelled: false,
    },
    order: { total: centavosSinValidar(15000), version: 1 },
    notice: {
      transactionId: "tx-1",
      chargeId: "chg-1",
      bankAccountId: "ba-1",
      apiKeyId: "key-1",
      amount: "150.00",
    },
    transaction: toEvidence(transaction),
    store: { bankAccountId: "ba-1", apiKeyId: "key-1" },
  };
  return decidePayment(input, { payableTypeByChannel: { qr: "API_CODI_QR", push: "API_CODI_PN" } });
}

describe("evidence", () => {
  test("carries the exact literals, the charge and the paid time in milliseconds", () => {
    expect(toEvidence(paid)).toEqual({
      transactionId: "tx-1",
      status: "PAID",
      paymentMethod: "CODI",
      payableType: "API_CODI_QR",
      currency: "MXN",
      chargeId: "chg-1",
      paidAtMs: 1_700_000_000_000,
      amount: "150.00",
      base: "150.00",
      tip: "0",
      fee: "0",
      applicationFee: undefined,
      bankAccountId: undefined,
    });
    expect(decide(paid).kind).toBe("confirm");
  });

  test("keeps a payment without paid time pending", () => {
    const withoutTime: GatewayTransaction = { ...paid };
    delete (withoutTime as { paidAt?: Date }).paidAt;
    expect(toEvidence(withoutTime)).toBeUndefined();
    expect(decide(withoutTime)).toMatchObject({ kind: "pending" });
  });

  test("keeps a payment with an invalid paid time pending", () => {
    const invalidTime: GatewayTransaction = { ...paid, paidAt: new Date(Number.NaN) };
    expect(toEvidence(invalidTime)).toBeUndefined();
    expect(decide(invalidTime)).toMatchObject({ kind: "pending" });
  });

  test("keeps a payment without its charge pending", () => {
    const withoutCharge: GatewayTransaction = { ...paid };
    delete (withoutCharge as { chargeId?: string }).chargeId;
    expect(toEvidence(withoutCharge)).toBeUndefined();
    expect(decide(withoutCharge)).toMatchObject({ kind: "pending" });
  });
});
