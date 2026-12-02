import {
  decidePayment,
  type PaymentDecision,
  type StoreAccount,
  type VerifiedNotice,
} from "../core/decision.js";
import type { DiagnosticLoggerPort } from "../ports/diagnostics.js";
import type {
  AttemptId,
  ChargeAttempt,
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
  "findAttempt" | "confirmedTransactionId" | "applyNotice" | "recordNotice" | "recordChargeIssued"
>;

export interface NoticeHandlerDeps {
  readonly verifyNotice: NoticeVerifierPort;
  readonly gateway: NoticeGateway;
  readonly persistence: NoticePersistence;
  readonly orders: OrderSnapshotPort;
  readonly store: StoreAccount;
  readonly clock: ClockPort;
  /** Security and unrecognised-notice events. */
  readonly logger: DiagnosticLoggerPort;
}

export interface NoticeRequest {
  readonly rawBody: Uint8Array;
  readonly headers: Readonly<Record<string, string>>;
}

export interface NoticeResponse {
  readonly status: 200 | 401 | 413 | 503;
  readonly decision?: PaymentDecision;
}

/**
 * The whole path of a payment notice, in an order the store cannot change: verify the signature
 * over the raw bytes, find the attempt, query the gateway with its own credentials, let the core
 * decide, and apply the decision in one transaction. Only a bad signature gets a 4xx; a notice that
 * does not settle anything gets a 2xx, because the money has already moved and a 4xx would make
 * the gateway retry forever. A storage failure gets a 503 so the gateway retries.
 */
export function createNoticeHandler(input: NoticeHandlerDeps) {
  const deps = { ...input };
  const log = (name: string, fields: Readonly<Record<string, string>> = {}) =>
    deps.logger.event(name, fields);

  /** An authentic notice that settles nothing: its id is recorded once and the answer is a 2xx (D9). */
  /**
   * An authentic payment for a charge this store does not know: money that arrived, kept as an
   * incident with the notice so it is never lost.
   */
  async function unknownPayment(eventId: string, notice: VerifiedNotice): Promise<NoticeResponse> {
    await deps.persistence.recordNotice({
      eventId,
      receivedAt: deps.clock.now(),
      incident: { reason: "unknown_attempt", transactionId: notice.transactionId },
    });
    log("notice_unmatched", { eventId });
    return { status: 200 };
  }

  /**
   * A charge whose creation stayed uncertain never told its attempt the charge id. The
   * authenticated query brings back the reference the attempt sent, which names it; the attempt
   * learns its charge and the notice settles it like any other.
   */
  async function attemptByReference(notice: VerifiedNotice): Promise<ChargeAttempt | undefined> {
    const transaction = await deps.gateway.getTransaction(notice.transactionId);
    if (transaction?.reference === undefined) return undefined;
    const attempt = await deps.persistence.findAttempt({ attemptId: transaction.reference as AttemptId });
    if (!attempt || attempt.chargeId !== null) return undefined;
    const chargeId = transaction.chargeId ?? notice.chargeId;
    if (chargeId !== notice.chargeId) return undefined;
    await deps.persistence.recordChargeIssued({ attemptId: attempt.attemptId, chargeId });
    return { ...attempt, chargeId, state: "charge_issued" };
  }

  async function unsettled(eventId: string, event: string): Promise<NoticeResponse> {
    await deps.persistence.recordNotice({ eventId, receivedAt: deps.clock.now() });
    log(event, { eventId });
    return { status: 200 };
  }

  return async (request: NoticeRequest): Promise<NoticeResponse> => {
    const verified = deps.verifyNotice(request);
    if (!verified.ok) {
      // Nothing from an unverified request is logged: its id is whatever the sender chose.
      log(verified.status === 413 ? "notice_too_large" : "notice_signature_invalid");
      return { status: verified.status };
    }
    try {
      const notice = deps.gateway.parseNotice(verified.body);
      if (!notice) return await unsettled(verified.eventId, "notice_unrecognized");
      const attempt =
        (await deps.persistence.findAttempt({ chargeId: notice.chargeId })) ??
        (await attemptByReference(notice));
      if (!attempt) return await unknownPayment(verified.eventId, notice);
      const { orderId } = attempt;
      const snapshot = await deps.orders.getOrderSnapshot(orderId);
      if (!snapshot) return await unknownPayment(verified.eventId, notice);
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
      // The answer says what the database did, not what the core asked for.
      if (applied === "duplicate") return { status: 200 };
      if (applied === "not_pending" && decision.kind === "confirm") {
        return {
          status: 200,
          decision: { kind: "incident", reason: "late_payment", transactionId: decision.transactionId },
        };
      }
      if (applied === "duplicate_payment" && decision.kind === "confirm") {
        return {
          status: 200,
          decision: { kind: "incident", reason: "duplicate_payment", transactionId: decision.transactionId },
        };
      }
      return { status: 200, decision };
    } catch (cause) {
      deps.logger.error(cause);
      return { status: 503 };
    }
  };
}
