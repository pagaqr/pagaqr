import { decidePayment, type PaymentDecision, type StoreAccount } from "../core/decision.js";
import type {
  ChargeAttempt,
  ClockPort,
  GatewayTransaction,
  LoggerPort,
  OrderId,
  OrderSnapshotPort,
  PaymentGatewayPort,
  PersistencePort,
  RecentPaymentConfirmation,
} from "../ports/outbound.js";
import { toEvidence } from "./evidence.js";
import { announceIncident, decisionAfterSettlement } from "./settled-decision.js";

/** How long after its expiry an attempt is still reconciled: a payment made in time can arrive late. */
export const RECONCILE_GRACE_MS = 30 * 60_000;
/** Give an in-flight gateway request time to finish recording its charge. */
const PENDING_RECONCILE_DELAY_MS = 60_000;
/** pey's clock and the store's may drift: a payment proves the listing reached before an attempt only by more than this. */
const CLOCK_MARGIN_MS = 5 * 60_000;
/** The listing is walked at most this many pages; a cursor that does not advance stops it sooner. */
const MAX_PAGES = 50;
const CONFIRMATION_LOOKBACK_MS = 60 * 60_000;
const MAX_RECENT_CONFIRMATIONS = 50;

export interface ReconcilerDeps {
  readonly gateway: Pick<PaymentGatewayPort, "profile" | "listAccountTransactions">;
  readonly persistence: Pick<
    PersistencePort,
    | "listAttemptsToReconcile"
    | "listRecentConfirmations"
    | "recordChargeIssued"
    | "recordChargeFailed"
    | "confirmedTransactionId"
    | "applyReconciliation"
  >;
  readonly orders: OrderSnapshotPort;
  readonly store: StoreAccount;
  readonly clock: ClockPort;
  readonly logger: LoggerPort;
}

interface Page {
  readonly items: readonly GatewayTransaction[];
}

interface Listing {
  readonly pages: readonly Page[];
  /** Whether the walk reached the end of the account's history. */
  readonly complete: boolean;
}

/** A charge the attempt knows is matched by its id; an attempt without one, by its reference. */
const sameCharge = (tx: GatewayTransaction, attempt: ChargeAttempt) =>
  attempt.chargeId !== null ? tx.chargeId === attempt.chargeId : tx.reference === attempt.attemptId;

/**
 * Recovers payments whose notice was lost, with the authenticated listing of the store's own
 * account. A decision needs a positive match by charge; without one, the order stays pending.
 */
export function createReconciler(deps: ReconcilerDeps) {
  async function listing(): Promise<Listing> {
    const pages: Page[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let n = 0; n < MAX_PAGES; n++) {
      const page = await deps.gateway.listAccountTransactions({
        bankAccountId: deps.store.bankAccountId,
        ...(cursor === undefined ? {} : { cursor }),
      });
      if (!page) {
        deps.logger.event("reconcile_listing_unavailable", {});
        break;
      }
      pages.push(page);
      if (page.nextCursor === null) return { pages, complete: true };
      if (seen.has(page.nextCursor)) break;
      seen.add(page.nextCursor);
      cursor = page.nextCursor;
    }
    return { pages, complete: false };
  }

  /**
   * A live attempt nobody paid is retired once its payment can no longer exist:
   * past its expiry and the grace, and with a listing that covers its whole life (the end of the
   * history, or a payment older than the attempt). A partial listing leaves it unchanged.
   */
  function abandoned(attempt: ChargeAttempt, walked: Listing, now: Date): boolean {
    if (
      attempt.state !== "pending" &&
      attempt.state !== "charge_issued" &&
      attempt.state !== "charge_uncertain"
    )
      return false;
    if (attempt.expiresAt.getTime() + RECONCILE_GRACE_MS > now.getTime()) return false;
    return (
      walked.complete ||
      walked.pages.some((page) =>
        page.items.some(
          (tx) =>
            tx.paidAt !== undefined && tx.paidAt.getTime() < attempt.createdAt.getTime() - CLOCK_MARGIN_MS,
        ),
      )
    );
  }

  function checkConfirmations(confirmations: readonly RecentPaymentConfirmation[], walked: Listing) {
    if (confirmations.length === 0) return;
    const transactions = walked.pages.flatMap((page) => page.items);
    const reportMismatch = (confirmation: RecentPaymentConfirmation) =>
      deps.logger.event("reconcile_confirmation_discrepancy", { transactionId: confirmation.transactionId });
    for (const confirmation of confirmations) {
      const found = transactions.find(
        (transaction) => transaction.transactionId === confirmation.transactionId,
      );
      if (!found) {
        if (walked.complete) reportMismatch(confirmation);
        continue;
      }
      const comparison = decidePayment(
        {
          attempt: {
            chargeId: confirmation.chargeId ?? "",
            orderVersion: confirmation.orderVersion,
            channel: confirmation.channel,
            expiresAtMs: confirmation.expiresAt.getTime(),
            cancelled: false,
          },
          order: { total: confirmation.amount, version: confirmation.orderVersion },
          transaction: toEvidence(found),
          store: deps.store,
        },
        deps.gateway.profile,
      );
      if (comparison.kind !== "confirm" || comparison.amount !== confirmation.amount)
        reportMismatch(confirmation);
    }
  }

  return async function reconcile(input: {
    readonly orderId?: OrderId;
  }): Promise<readonly PaymentDecision[]> {
    const now = deps.clock.now();
    const attempts = (
      await deps.persistence.listAttemptsToReconcile({
        now,
        graceMs: RECONCILE_GRACE_MS,
        pendingBefore: new Date(now.getTime() - PENDING_RECONCILE_DELAY_MS),
      })
    ).filter((attempt) => input.orderId === undefined || attempt.orderId === input.orderId);
    const confirmations =
      (await deps.persistence.listRecentConfirmations?.({
        since: new Date(now.getTime() - CONFIRMATION_LOOKBACK_MS),
        limit: MAX_RECENT_CONFIRMATIONS,
        ...(input.orderId === undefined ? {} : { orderId: input.orderId }),
      })) ?? [];
    if (attempts.length === 0 && confirmations.length === 0) return [];
    const walked = await listing();
    checkConfirmations(confirmations, walked);
    const { pages } = walked;
    const decisions: PaymentDecision[] = [];
    for (const attempt of attempts) {
      let found: GatewayTransaction | undefined;
      for (const page of pages) {
        const match = page.items.find((tx) => sameCharge(tx, attempt));
        if (match) {
          found = match;
          break;
        }
      }
      const snapshot = await deps.orders.getOrderSnapshot(attempt.orderId);
      if (!found && abandoned(attempt, walked, now)) {
        await deps.persistence.recordChargeFailed({ attemptId: attempt.attemptId });
        continue;
      }
      if (!found || !snapshot) {
        decisions.push({ kind: "pending", reason: "awaiting_verifiable_evidence" });
        continue;
      }
      // An uncertain attempt learns its charge from the match by reference.
      const chargeId = attempt.chargeId ?? found.chargeId;
      if (attempt.state !== "pending" && attempt.chargeId === null && chargeId !== undefined) {
        await deps.persistence.recordChargeIssued({ attemptId: attempt.attemptId, chargeId });
      }
      const decision = decidePayment(
        {
          attempt: {
            chargeId: chargeId ?? "",
            orderVersion: attempt.orderVersion,
            channel: attempt.channel,
            expiresAtMs: attempt.expiresAt.getTime(),
            cancelled: attempt.cancelled || snapshot.cancelled,
          },
          order: {
            total: snapshot.total,
            version: snapshot.version,
            confirmedTransactionId: await deps.persistence.confirmedTransactionId(attempt.orderId),
          },
          transaction: toEvidence(found),
          store: deps.store,
        },
        deps.gateway.profile,
      );
      if (decision.kind === "pending") {
        decisions.push(decision);
        continue;
      }
      const result = await deps.persistence.applyReconciliation({
        attemptId: attempt.attemptId,
        decidedAt: now,
        decision,
        ...(attempt.state === "pending" && decision.kind === "confirm" && chargeId !== undefined
          ? { recoveredChargeId: chargeId }
          : {}),
      });
      // Its money is already an incident, recorded by another path: the attempt has nothing left.
      if (
        result === "duplicate" &&
        (attempt.state === "charge_issued" || attempt.state === "charge_uncertain")
      ) {
        await deps.persistence.recordChargeFailed({ attemptId: attempt.attemptId });
      }
      const recorded = decisionAfterSettlement(decision, result);
      if (recorded?.kind === "incident") announceIncident(deps.logger, recorded.reason);
      if (recorded !== undefined) decisions.push(recorded);
    }
    return decisions;
  };
}
