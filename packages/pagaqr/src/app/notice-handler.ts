import { decidePayment, type PaymentDecision, type StoreAccount } from "../core/decision.js";
import type {
  ClockPort,
  NoticeVerifierPort,
  OrderSnapshotPort,
  PaymentGatewayPort,
  PersistencePort,
} from "../ports/outbound.js";
import { toEvidence } from "./evidence.js";

/** The parts of the gateway port the notice handler uses. */
export type NoticeGateway = Pick<PaymentGatewayPort, "profile" | "parseNotice" | "getTransaction">;

/** The parts of the persistence port the notice handler uses. */
export type NoticePersistence = Pick<
  PersistencePort,
  "findAttempt" | "confirmedTransactionId" | "applyNotice"
>;

export interface NoticeHandlerDeps {
  readonly verifyNotice: NoticeVerifierPort;
  readonly gateway: NoticeGateway;
  readonly persistence: NoticePersistence;
  readonly orders: OrderSnapshotPort;
  readonly store: StoreAccount;
  readonly clock: ClockPort;
}

export interface NoticeRequest {
  readonly rawBody: Uint8Array;
  readonly headers: Readonly<Record<string, string>>;
}

export interface NoticeResponse {
  readonly status: 200 | 401 | 503;
  readonly decision?: PaymentDecision;
}

/**
 * The whole path of a payment notice, in an order the store cannot change: verify the signature
 * over the raw bytes, find the attempt, query the gateway with its own credentials, let the core
 * decide, and apply the decision in one transaction. Only a bad signature gets a 4xx; a notice that
 * does not settle anything gets a 2xx, because the money has already moved and a 4xx would make
 * the gateway retry forever. A storage failure gets a 503 so the gateway retries.
 */
export function createNoticeHandler(deps: NoticeHandlerDeps) {
  return async (request: NoticeRequest): Promise<NoticeResponse> => {
    const verified = deps.verifyNotice(request);
    if (!verified.ok) return { status: 401 };
    try {
      const notice = deps.gateway.parseNotice(verified.body);
      if (!notice) return { status: 200 };
      const attempt = await deps.persistence.findAttempt({ chargeId: notice.chargeId });
      if (!attempt) return { status: 200 };
      const { orderId } = attempt;
      const snapshot = await deps.orders.getOrderSnapshot(orderId);
      if (!snapshot) return { status: 200 };
      const transaction = await deps.gateway.getTransaction(notice.transactionId);
      const decision = decidePayment(
        {
          attempt: {
            chargeId: attempt.chargeId ?? "",
            orderVersion: attempt.orderVersion,
            channel: attempt.channel,
            expiresAtMs: attempt.expiresAt.getTime(),
            // A cancelled order is never confirmed, whatever the attempt says.
            cancelled: attempt.cancelled || snapshot.cancelled,
          },
          order: {
            total: snapshot.total,
            version: snapshot.version,
            confirmedTransactionId: await deps.persistence.confirmedTransactionId(orderId),
          },
          notice,
          transaction: transaction ? toEvidence(transaction) : undefined,
          store: deps.store,
        },
        deps.gateway.profile,
      );
      if (decision.kind === "pending") return { status: 200, decision };
      const applied = await deps.persistence.applyNotice({
        eventId: verified.eventId,
        receivedAt: deps.clock.now(),
        attemptId: attempt.attemptId,
        decision,
      });
      if (applied === "duplicate_payment" && decision.kind === "confirm") {
        return {
          status: 200,
          decision: { kind: "incident", reason: "duplicate_payment", transactionId: decision.transactionId },
        };
      }
      return { status: 200, decision };
    } catch {
      return { status: 503 };
    }
  };
}
