import { expect, test } from "vitest";
import { chargeRequest, qrUrl, statusRequest } from "../../src/contract.js";

test("normalizes trailing path separators on every checkout route", () => {
  const base = "/api/store/payments///";
  expect(chargeRequest(base, { orderId: "order-1", orderVersion: 2, channel: "qr" }).url).toBe(
    "/api/store/payments/charge",
  );
  expect(statusRequest(base, "order-1").url).toBe("/api/store/payments/orders/order-1/status");
  expect(qrUrl(base, "order-1", 2)).toBe("/api/store/payments/orders/order-1/qr?r=2");
  expect(statusRequest("/", "order-1").url).toBe("/orders/order-1/status");
});
