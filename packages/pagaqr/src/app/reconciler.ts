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
} from "../ports/outbound.js";
import { toEvidence } from "./evidence.js";
import { decisionAfterSettlement } from "./settled-decision.js";

/** How long after its expiry an attempt is still reconciled: a payment made in time can arrive late. */
export const RECONCILE_GRACE_MS = 30 * 60_000;
/** The listing is walked at most this many pages; a cursor that does not advance stops it sooner. */
const MAX_PAGES = 50;

export interface ReconcilerDeps {
  readonly gateway: Pick<PaymentGatewayPort, "profile" | "listAccountTransactions">;
  readonly persistence: Pick<
    PersistencePort,
    "listAttemptsToReconcile" | "recordChargeIssued" | "confirmedTransactionId" | "applyReconciliation"
  >;
  readonly orders: OrderSnapshotPort;
  readonly store: StoreAccount;
  readonly clock: ClockPort;
  readonly logger: LoggerPort;
}

interface Page {
  readonly items: readonly GatewayTransaction[];
}

/** A charge the attempt knows is matched by its id; an attempt without one, by its reference. */
const sameCharge = (tx: GatewayTransaction, attempt: ChargeAttempt) =>
  attempt.chargeId !== null ? tx.chargeId === attempt.chargeId : tx.reference === attempt.attemptId;

/**
 * Recovers payments whose notice was lost, with the authenticated listing of the store's own
 * account. A decision needs a positive match by charge; without one, the order stays pending.
 */
export function createReconciler(deps: ReconcilerDeps) {
  async function listing(): Promise<readonly Page[]> {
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
      if (page.nextCursor === null || seen.has(page.nextCursor)) break;
      seen.add(page.nextCursor);
      cursor = page.nextCursor;
    }
    return pages;
  }

  return async function reconcile(input: {
    readonly orderId?: OrderId;
  }): Promise<readonly PaymentDecision[]> {
    const now = deps.clock.now();
    const attempts = (
      await deps.persistence.listAttemptsToReconcile({ now, graceMs: RECONCILE_GRACE_MS })
    ).filter((attempt) => input.orderId === undefined || attempt.orderId === input.orderId);
    if (attempts.length === 0) return [];
    const pages = await listing();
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
      if (!found || !snapshot) {
        decisions.push({ kind: "pending", reason: "awaiting_verifiable_evidence" });
        continue;
      }
      // An uncertain attempt learns its charge from the match by reference.
      const chargeId = attempt.chargeId ?? found.chargeId;
      if (attempt.chargeId === null && chargeId !== undefined) {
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
      });
      const recorded = decisionAfterSettlement(decision, result);
      if (recorded !== undefined) decisions.push(recorded);
    }
    return decisions;
  };
}
