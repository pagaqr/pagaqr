import type { PaymentDecision } from "../core/decision.js";
import type { PaymentState } from "../core/payment.js";
import type { Channel, FulfillmentOrder, OrderId, OrderTimelineEntry, PaymentIncident } from "./outbound.js";

// Inbound ports: what a store asks of pagaqr. Framework adapters (Fetch,
// Express) translate HTTP into these calls; the store never calls the core directly.

export type StartChargeResult =
  | {
      readonly kind: "qr";
      readonly chargeId: string;
      readonly qrPayload: string;
      readonly qrImage?: string;
      readonly expiresAt: Date;
    }
  | { readonly kind: "push_sent"; readonly expiresAt: Date }
  /** The gateway may have created the charge: nothing new is sent until this one expires. */
  | { readonly kind: "uncertain"; readonly expiresAt: Date }
  | {
      readonly kind: "rejected";
      readonly reason:
        | "active_attempt"
        | "push_limit"
        | "store_limit"
        | "charges_disabled"
        | "order_already_paid"
        | "order_not_found"
        | "order_cancelled"
        | "invalid_total"
        | "gateway_rejected"
        /** The order is no longer the version the buyer saw: nothing was reserved or sent. */
        | "order_changed";
    };

export interface OrderPaymentStatus {
  readonly state: PaymentState;
  /** Present only while an attempt is live: reserved, issued or uncertain. */
  readonly channel?: Channel;
}

export interface PagaqrInboundPort {
  /** Reads the order's trace in insertion order. The store authorizes access before calling this. */
  getOrderTimeline(orderId: OrderId): Promise<readonly OrderTimelineEntry[]>;

  /** Starts a charge for an order; the amount always comes from the server-side snapshot. */
  startCharge(input: {
    readonly orderId: OrderId;
    readonly channel: Channel;
    readonly phone?: string;
    /** The order version the buyer saw; when given, a different snapshot is rejected as `order_changed`. */
    readonly expectedVersion?: number;
  }): Promise<StartChargeResult>;

  /** Handles a payment notice whose raw body and headers are exactly as received. */
  handlePaymentNotice(input: {
    readonly rawBody: Uint8Array;
    /** Reception time from the HTTP adapter, before it waits for body or application startup. */
    readonly receivedAt?: Date;
    readonly headers: Readonly<Record<string, string>>;
  }): Promise<{ readonly status: 200 | 204 | 401 | 413 | 503; readonly decision?: PaymentDecision }>;

  /** Reconciles attempts whose notice may have been lost, using authenticated queries only. */
  reconcile(input: { readonly orderId?: OrderId }): Promise<readonly PaymentDecision[]>;

  /** Lends the store up to `limit` paid orders to fulfil; one it never acknowledges comes back. */
  takeOrdersToFulfill(limit: number): Promise<readonly FulfillmentOrder[]>;

  /** Marks an order as fulfilled, so it is never handed out again. */
  acknowledgeFulfilled(orderId: OrderId): Promise<void>;

  /**
   * The payments kept as incidents and not yet resolved, oldest first, for the store to work through. The gateway has no
   * refund operation: the store returns the money from its bank.
   */
  listIncidents(input: { readonly limit: number }): Promise<readonly PaymentIncident[]>;

  /** Marks an incident resolved once the store has dealt with it; it is not listed again. */
  resolveIncident(incidentId: string): Promise<void>;

  /**
   * Reads the state of an order's payment from storage and the store's snapshot, without calling the gateway. An order
   * without an attempt for its current version is `pending`, or `cancelled` if the store cancelled it; a live attempt
   * also tells its channel.
   */
  getOrderStatus(
    orderId: OrderId,
    selection?: { readonly chargeId: string },
  ): Promise<OrderPaymentStatus | undefined>;
}
