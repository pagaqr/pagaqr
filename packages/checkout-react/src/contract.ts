/**
 * The HTTP contract between the checkout and the store's payment routes, described with the
 * package's own types: the SDK resolves to a failing guard in the browser, so it is never imported.
 */

/** Every payment state the status route can return. Kept equal to the SDK's by a type test. */
export type CheckoutPaymentState =
  "pending" | "charge_issued" | "charge_uncertain" | "paid" | "fulfillment_queued" | "expired" | "cancelled";

export type Channel = "qr" | "push";

export type ChargeBody =
  | { readonly orderId: string; readonly orderVersion: number; readonly channel: "qr" }
  | {
      readonly orderId: string;
      readonly orderVersion: number;
      readonly channel: "push";
      readonly phone: string;
    };

export interface ContractRequest {
  readonly url: string;
  readonly init: RequestInit;
}

const SAME_ORIGIN = {
  mode: "same-origin",
  credentials: "same-origin",
  redirect: "error",
  cache: "no-store",
} as const satisfies RequestInit;

/**
 * A base path is a local absolute path: one leading slash, plain segments, and nothing a
 * browser could read as another origin, a query, a fragment or a step out of the path.
 */
export function isLocalBasePath(basePath: string): boolean {
  if (!/^\/[A-Za-z0-9\-._~/]*$/.test(basePath) || basePath.startsWith("//")) return false;
  return basePath.split("/").every((segment) => segment !== "." && segment !== "..");
}

function base(basePath: string): string {
  let end = basePath.length;
  while (end > 0 && basePath[end - 1] === "/") end--;
  return basePath.slice(0, end);
}

function orderPath(basePath: string, orderId: string): string {
  return `${base(basePath)}/orders/${encodeURIComponent(orderId)}`;
}

export function chargeRequest(basePath: string, body: ChargeBody, consentVersion?: string): ContractRequest {
  return {
    url: `${base(basePath)}/charge`,
    init: {
      ...SAME_ORIGIN,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(body.channel === "push" && consentVersion ? { "X-PagaQR-Privacy-Notice": consentVersion } : {}),
      },
      body: JSON.stringify(body),
    },
  };
}

export function statusRequest(basePath: string, orderId: string, signal?: AbortSignal): ContractRequest {
  return {
    url: `${orderPath(basePath, orderId)}/status`,
    init: { ...SAME_ORIGIN, method: "GET", ...(signal ? { signal } : {}) },
  };
}

/** The QR image is always served by the store route; `revision` only busts the browser cache. */
export function qrUrl(basePath: string, orderId: string, revision: number): string {
  return `${orderPath(basePath, orderId)}/qr?r=${revision}`;
}
