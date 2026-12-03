/**
 * The answers of the payment routes, as the buyer checkout consumes them. Each example names the HTTP status, the
 * headers that matter and the body; `expiresAt` stands for any ISO 8601 date.
 *
 * Only the answers this store can produce through its routes are listed. The gateway faults (`uncertain`,
 * `gateway_rejected`), the limits (`push_limit`, `store_limit`), the payments switch (`charges_disabled`) and an
 * invalid total (the store never builds one) are proven against the SDK adapter itself, in
 * packages/postgres/test/integration/fetch-routes.test.ts.
 */
export const ANY_DATE = "<iso-date>";

export interface ContractExample {
  readonly status: number;
  readonly contentType: string;
  readonly body: unknown;
}

const json = (status: number, body: unknown): ContractExample => ({
  status,
  contentType: "application/json",
  body,
});

export const PAYMENT_CONTRACT = {
  chargeQr: json(201, { kind: "qr", expiresAt: ANY_DATE }),
  chargePush: json(202, { kind: "push_sent", expiresAt: ANY_DATE }),
  chargeInvalid: json(400, { error: "invalid_request" }),
  chargeForeignOrigin: json(403, { error: "forbidden" }),
  chargeForeignOrder: json(404, { error: "order_not_found" }),
  chargeActiveAttempt: json(409, { error: "active_attempt" }),
  chargeOrderChanged: json(409, { error: "order_changed" }),
  chargeOrderCancelled: json(409, { error: "order_cancelled" }),
  statusPending: json(200, { state: "pending" }),
  statusIssuedQr: json(200, { state: "charge_issued", channel: "qr" }),
  statusCancelled: json(200, { state: "cancelled" }),
  statusForeign: json(404, { error: "order_not_found" }),
  qrImage: { status: 200, contentType: "image/png", body: "png" },
  qrMissing: json(404, { error: "order_not_found" }),
  unavailable: json(503, { error: "unavailable" }),
} satisfies Record<string, ContractExample>;
