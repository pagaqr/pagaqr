import { createHash } from "node:crypto";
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
import { announceIncident, decisionAfterSettlement } from "./settled-decision.js";

/** The parts of the gateway port the notice handler uses. */
export type NoticeGateway = Pick<PaymentGatewayPort, "profile" | "parseNotice" | "getTransaction">;

/** The parts of the persistence port the notice handler uses. */
export type NoticePersistence = Pick<
  PersistencePort,
  | "findAttempt"
  | "confirmedTransactionId"
  | "applyNotice"
  | "recordNotice"
  | "recordNoticeReceipt"
  | "recordChargeIssued"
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
  readonly receivedAt?: Date;
  readonly headers: Readonly<Record<string, string>>;
}

interface VerifiedDelivery {
  readonly eventId: string;
  readonly receivedAt: Date;
  readonly receiptSha256: string;
}

/** A signal verified at ingress, for a queue accessible only to the store's payment processor. */
export interface AuthenticatedNoticeWork {
  readonly eventId: string;
  readonly receivedAtMs: number;
  readonly receiptSha256: string;
  readonly notice: VerifiedNotice | null;
}

export interface NoticeQueuePort {
  /** "durable" also covers a redelivery already persisted with the same receipt. */
  enqueue(work: AuthenticatedNoticeWork): Promise<"durable" | "full">;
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
function noticePipeline(input: NoticeHandlerDeps) {
  const deps = { ...input };
  const log = (name: string, fields: Readonly<Record<string, string>> = {}) =>
    deps.logger.event(name, fields);

  /** An authentic notice that settles nothing: its id is recorded once and the answer is a 2xx (D9). */
  /**
   * An authentic payment for a charge this store does not know: money that arrived, kept as an
   * incident with the notice so it is never lost.
   */
  async function unknownPayment(delivery: VerifiedDelivery, notice: VerifiedNotice): Promise<NoticeResponse> {
    const recorded = await deps.persistence.recordNotice({
      ...delivery,
      decidedAt: deps.clock.now(),
      incident: { reason: "unknown_attempt", transactionId: notice.transactionId },
    });
    log("notice_unmatched", { eventId: delivery.eventId });
    if (recorded === "recorded") announceIncident(deps.logger, "unknown_attempt");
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

  async function unsettled(delivery: VerifiedDelivery, event: string): Promise<NoticeResponse> {
    await deps.persistence.recordNotice(delivery);
    log(event, { eventId: delivery.eventId });
    return { status: 200 };
  }

  async function settle(work: AuthenticatedNoticeWork): Promise<NoticeResponse> {
    const { eventId, receivedAtMs, receiptSha256, notice } = work;
    const delivery = { eventId, receivedAt: new Date(receivedAtMs), receiptSha256 };
    if (!notice) return await unsettled(delivery, "notice_unrecognized");
    const attempt =
      (await deps.persistence.findAttempt({ chargeId: notice.chargeId })) ??
      (await attemptByReference(notice));
    if (!attempt) return await unknownPayment(delivery, notice);
    const { orderId } = attempt;
    const snapshot = await deps.orders.getOrderSnapshot(orderId);
    if (!snapshot) return await unknownPayment(delivery, notice);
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
    if (decision.kind === "pending") {
      log("notice_pending", { eventId: eventId, transactionId: notice.transactionId });
      return { status: 200, decision };
    }
    const applied = await deps.persistence.applyNotice({
      ...delivery,
      decidedAt: deps.clock.now(),
      attemptId: attempt.attemptId,
      decision,
    });
    if (applied === "duplicate" || applied === "already_confirmed") {
      log("notice_duplicate", { eventId: eventId, attemptId: attempt.attemptId });
    }
    const recorded = decisionAfterSettlement(decision, applied);
    if (recorded?.kind === "incident") announceIncident(deps.logger, recorded.reason);
    return recorded === undefined ? { status: 200 } : { status: 200, decision: recorded };
  }

  async function receive(
    request: NoticeRequest,
    consume: (work: AuthenticatedNoticeWork) => Promise<NoticeResponse>,
  ) {
    const receivedAt = request.receivedAt ?? deps.clock.now();
    const verified = deps.verifyNotice(request);
    if (!verified.ok) {
      // Nothing from an unverified request is logged: its id is whatever the sender chose.
      log(verified.status === 413 ? "notice_too_large" : "notice_signature_invalid");
      return { status: verified.status } as const;
    }
    log("notice_authenticated");
    try {
      const delivery = {
        eventId: verified.eventId,
        receivedAt,
        receiptSha256: createHash("sha256").update(request.rawBody).digest("hex"),
      };
      const notice = deps.gateway.parseNotice(verified.body);
      const receipt = await deps.persistence.recordNoticeReceipt?.({
        eventId: verified.eventId,
        receivedAt,
        bodySha256: delivery.receiptSha256,
        transactionId: notice?.transactionId ?? null,
        chargeId: notice?.chargeId ?? null,
      });
      if (receipt === "conflict") {
        log("notice_receipt_conflict", { eventId: verified.eventId });
        return { status: 503 } as const;
      }
      return await consume({
        eventId: delivery.eventId,
        receivedAtMs: receivedAt.getTime(),
        receiptSha256: delivery.receiptSha256,

        notice: notice
          ? {
              transactionId: notice.transactionId,
              chargeId: notice.chargeId,
              bankAccountId: notice.bankAccountId,
              apiKeyId: notice.apiKeyId,
              amount: notice.amount,
            }
          : null,
      });
    } catch (cause) {
      deps.logger.error(cause);
      return { status: 503 } as const;
    }
  }

  return { receive, settle };
}

export function createNoticeHandler(deps: NoticeHandlerDeps) {
  const pipeline = noticePipeline(deps);
  return (request: NoticeRequest): Promise<NoticeResponse> => pipeline.receive(request, pipeline.settle);
}

/** Decouples authenticated ingress from settlement for stores with a durable queue. */
export function createQueuedNoticeHandler(deps: NoticeHandlerDeps, queue: NoticeQueuePort) {
  if (!deps.persistence.recordNoticeReceipt)
    throw new TypeError("A durable authenticated receipt is required");
  const { receive, settle } = noticePipeline(deps);
  return {
    receive: (request: NoticeRequest): Promise<NoticeResponse> =>
      receive(request, async (work) => {
        const admission = await queue.enqueue(work);
        return { status: admission === "durable" ? 200 : 503 };
      }),
    async process(work: AuthenticatedNoticeWork): Promise<"retry" | "complete"> {
      let response: NoticeResponse;
      try {
        response = await settle(work);
      } catch (cause) {
        deps.logger.error(cause);
        return "retry";
      }
      return response.status === 503 || response.decision?.kind === "pending" ? "retry" : "complete";
    },
  };
}
