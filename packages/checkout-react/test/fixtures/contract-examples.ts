/**
 * One example per response the store's payment routes emit, shared by both sides of the
 * contract: the checkout builds its test double from them, and the demo store's route tests
 * (apps/demo/test/postgres/payment-routes.test.ts, apps/demo/test/integration/payment-route-modules.test.ts)
 * hold its mounted routes to the ones it can produce. The gateway faults, the limits, the payments
 * switch and an invalid total are proven against the SDK adapter itself, in
 * packages/postgres/test/integration/fetch-routes.test.ts. Paths are relative to the base path,
 * with `{orderId}` for the order.
 */

export interface ContractExample {
  readonly request: { readonly method: "GET" | "POST"; readonly path: string };
  readonly response: {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
    /** JSON body, or `png` for the QR image. */
    readonly body: unknown;
  };
}

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const JSON_HEADERS = { ...NO_STORE, "Content-Type": "application/json" } as const;
const EXPIRES_AT = "2026-12-08T18:04:30.000Z";

/** A 1×1 PNG, the smallest image the QR route could serve. */
export const PNG_BYTES = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=="),
  (char) => char.charCodeAt(0),
);

const charge = (status: number, body: unknown, headers: Record<string, string> = {}): ContractExample => ({
  request: { method: "POST", path: "/charge" },
  response: { status, headers: { ...JSON_HEADERS, ...headers }, body },
});

const status = (code: number, body: unknown): ContractExample => ({
  request: { method: "GET", path: "/orders/{orderId}/status" },
  response: { status: code, headers: JSON_HEADERS, body },
});

export const contractExamples = {
  "charge-qr": charge(201, { kind: "qr", expiresAt: EXPIRES_AT }),
  "charge-push-sent": charge(202, { kind: "push_sent", expiresAt: EXPIRES_AT }),
  "charge-uncertain": charge(202, { kind: "uncertain", expiresAt: EXPIRES_AT }),
  "charge-invalid-request": charge(400, { error: "invalid_request" }),
  "charge-forbidden": charge(403, { error: "forbidden" }),
  "charge-order-not-found": charge(404, { error: "order_not_found" }),
  "charge-method-not-allowed": charge(405, { error: "method_not_allowed" }, { Allow: "POST" }),
  "charge-active-attempt": charge(409, { error: "active_attempt" }),
  "charge-order-already-paid": charge(409, { error: "order_already_paid" }),
  "charge-order-cancelled": charge(409, { error: "order_cancelled" }),
  "charge-order-changed": charge(409, { error: "order_changed" }),
  "charge-invalid-total": charge(422, { error: "invalid_total" }),
  "charge-push-limit": charge(429, { error: "push_limit" }),
  "charge-store-limit": charge(429, { error: "store_limit" }),
  "charge-gateway-rejected": charge(502, { error: "gateway_rejected" }),
  "charge-charges-disabled": charge(503, { error: "charges_disabled" }),
  "charge-unavailable": charge(503, { error: "unavailable" }),
  "status-pending": status(200, { state: "pending" }),
  "status-pending-qr": status(200, { state: "pending", channel: "qr" }),
  "status-pending-push": status(200, { state: "pending", channel: "push" }),
  "status-charge-issued-qr": status(200, { state: "charge_issued", channel: "qr" }),
  "status-charge-issued-push": status(200, { state: "charge_issued", channel: "push" }),
  "status-charge-uncertain": status(200, { state: "charge_uncertain", channel: "qr" }),
  "status-paid": status(200, { state: "paid" }),
  "status-fulfillment-queued": status(200, { state: "fulfillment_queued" }),
  "status-expired": status(200, { state: "expired" }),
  "status-cancelled": status(200, { state: "cancelled" }),
  "status-order-not-found": status(404, { error: "order_not_found" }),
  "status-method-not-allowed": {
    request: { method: "GET", path: "/orders/{orderId}/status" },
    response: {
      status: 405,
      headers: { ...JSON_HEADERS, Allow: "GET" },
      body: { error: "method_not_allowed" },
    },
  },
  "status-unavailable": status(503, { error: "unavailable" }),
  "qr-image": {
    request: { method: "GET", path: "/orders/{orderId}/qr" },
    response: {
      status: 200,
      headers: { ...NO_STORE, "Content-Type": "image/png", "X-Content-Type-Options": "nosniff" },
      body: "png",
    },
  },
  "qr-order-not-found": {
    request: { method: "GET", path: "/orders/{orderId}/qr" },
    response: { status: 404, headers: JSON_HEADERS, body: { error: "order_not_found" } },
  },
} as const satisfies Record<string, ContractExample>;

export type ExampleName = keyof typeof contractExamples;
