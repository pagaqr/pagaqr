// The persistence contract every pagaqr adapter passes, ours or a third party's. It registers its
// tests with Vitest; an adapter calls it from its own battery with a factory over a real database.
import type {
  AttemptId,
  Centavos,
  Channel,
  OrderId,
  OrderSnapshot,
  PersistencePort,
  SettlingDecision,
} from "pagaqr";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

export interface PersistenceUnderTest {
  readonly persistence: PersistencePort;
  dispose(): Promise<void>;
}

const cents = (n: number) => n as Centavos;
let sequence = 0;
const order = (overrides: Partial<OrderSnapshot> = {}): OrderSnapshot => ({
  orderId: `ord-${String(++sequence)}-${String(Date.now())}` as OrderId,
  version: 1,
  total: cents(15000),
  cancelled: false,
  ...overrides,
});
const confirm = (transactionId: string): SettlingDecision => ({
  kind: "confirm",
  transactionId,
  amount: cents(15000),
  alerts: [],
});
const minutes = (n: number) => n * 60_000;

/**
 * Registers the contract. Each guarantee is one test; the factory gives each test a fresh,
 * migrated database, so no test sees another's rows.
 */
export function describePersistenceContract(
  name: string,
  factory: () => Promise<PersistenceUnderTest>,
): void {
  describe(`persistence contract: ${name}`, () => {
    let subject: PersistenceUnderTest;
    let port: PersistencePort;
    beforeEach(async () => {
      subject = await factory();
      port = subject.persistence;
    });
    afterEach(async () => {
      await subject.dispose();
    });

    const now = new Date("2026-12-02T12:00:00Z");
    const reserve = (snapshot: OrderSnapshot, channel: Channel = "qr", extra: { phoneKey?: string } = {}) =>
      port.reserveCharge({
        snapshot,
        channel,
        expiresAt: new Date(now.getTime() + minutes(10)),
        now,
        ...extra,
        ...(extra.phoneKey === undefined ? {} : { pushLimit: { max: 3, windowMs: minutes(10) } }),
      });
    async function issued(snapshot = order(), chargeId = `chg-${String(++sequence)}`) {
      const reserved = await reserve(snapshot);
      if (!reserved.reserved) throw new Error("not reserved");
      await port.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId });
      return { snapshot, attemptId: reserved.attempt.attemptId, chargeId };
    }

    test("keeps the order timeline in insertion order even when the clock goes back", async () => {
      expect("getOrderTimeline" in port).toBe(true);
      const { snapshot, attemptId } = await issued();
      await port.applyNotice({
        eventId: "timeline-notice",
        receivedAt: now,
        attemptId,
        decision: confirm("timeline-tx"),
      });
      await port.takeFulfillmentOrders({ limit: 1, leaseMs: 60_000, now });
      const earlier = new Date(now.getTime() - 1);
      await port.acknowledgeFulfillment({ orderId: snapshot.orderId, now: earlier });
      const entries = await port.getOrderTimeline(snapshot.orderId);
      expect(entries.map(({ kind }) => kind)).toEqual([
        "attempt_reserved",
        "charge_issued",
        "payment_confirmed",
        "fulfillment_queued",
        "fulfillment_acknowledged",
      ]);
      expect(entries.slice(2).map(({ occurredAt }) => occurredAt)).toEqual([now, now, earlier]);
      expect(entries[0]).toMatchObject({ channel: "qr", amount: cents(15000), orderVersion: 1 });
      expect(entries[2]).toMatchObject({ amount: cents(15000) });
    });

    test("never traces a confirmation whose transition was rejected", async () => {
      const first = await issued();
      const second = await issued();
      const decision = confirm("one-timeline-transaction");
      expect(await port.applyReconciliation({ attemptId: first.attemptId, decidedAt: now, decision })).toBe(
        "confirmed",
      );
      const applied = await port.applyReconciliation({
        attemptId: second.attemptId,
        decidedAt: now,
        decision,
      });
      expect(applied).not.toBe("confirmed");
      expect(await port.confirmedTransactionId(second.snapshot.orderId)).toBeNull();
      const entries = await port.getOrderTimeline(second.snapshot.orderId);
      expect(entries.map(({ kind }) => kind)).not.toContain("payment_confirmed");
      expect(entries.slice(0, 2).map(({ kind }) => kind)).toEqual(["attempt_reserved", "charge_issued"]);
    });

    test("returns an empty timeline for an unknown order", async () => {
      await issued();
      expect(await port.getOrderTimeline(order().orderId)).toEqual([]);
    });

    test("traces actual charge outcomes and both cancellation causes", async () => {
      const snapshot = order();
      const reserved = await reserve(snapshot, "push", { phoneKey: "test-derived-phone-key" });
      if (!reserved.reserved) throw new Error("not reserved");
      const { attemptId } = reserved.attempt;
      await port.recordChargeUncertain({ attemptId });
      await port.recordChargeUncertain({ attemptId });
      await port.recordChargeFailed({ attemptId });
      await port.recordChargeFailed({ attemptId });
      await issued(snapshot);
      const newer = { ...snapshot, version: 2 };
      await reserve(newer);
      expect(await reserve({ ...newer, cancelled: true })).toEqual({
        reserved: false,
        reason: "order_cancelled",
      });
      const entries = await port.getOrderTimeline(snapshot.orderId);
      expect(entries.map(({ kind, reason }) => [kind, reason])).toEqual([
        ["attempt_reserved", null],
        ["charge_uncertain", null],
        ["charge_failed", null],
        ["attempt_reserved", null],
        ["charge_issued", null],
        ["attempt_cancelled", "order_changed"],
        ["attempt_reserved", null],
        ["attempt_cancelled", "order_cancelled"],
      ]);
      expect(entries[0]).toMatchObject({ channel: "push", amount: cents(15000), orderVersion: 1 });
      expect(entries[6]).toMatchObject({ channel: "qr", orderVersion: 2 });
    });

    test("records expiration and reserves again without a phantom reservation", async () => {
      const snapshot = order();
      await issued(snapshot);
      expect(await reserve(snapshot)).toEqual({ reserved: false, reason: "active_attempt" });
      const replacementAt = new Date(now.getTime() + minutes(10));
      expect(
        await port.reserveCharge({
          snapshot,
          channel: "qr",
          now: replacementAt,
          expiresAt: new Date(replacementAt.getTime() + minutes(10)),
        }),
      ).toMatchObject({ reserved: true });
      expect((await port.getOrderTimeline(snapshot.orderId)).map(({ kind }) => kind)).toEqual([
        "attempt_reserved",
        "charge_issued",
        "attempt_expired",
        "attempt_reserved",
      ]);
    });

    test("traces a repeated lease and acknowledgement only once", async () => {
      const { snapshot, attemptId } = await issued();
      await port.applyReconciliation({ attemptId, decidedAt: now, decision: confirm("timeline-leased") });
      expect(await port.takeFulfillmentOrders({ limit: 1, leaseMs: 60_000, now })).toHaveLength(1);
      const later = new Date(now.getTime() + 60_000);
      expect(await port.takeFulfillmentOrders({ limit: 1, leaseMs: 60_000, now: later })).toHaveLength(1);
      await port.acknowledgeFulfillment({ orderId: snapshot.orderId, now: later });
      await port.acknowledgeFulfillment({ orderId: snapshot.orderId, now });
      const entries = await port.getOrderTimeline(snapshot.orderId);
      expect(entries.slice(2).map(({ kind, occurredAt }) => [kind, occurredAt])).toEqual([
        ["payment_confirmed", now],
        ["fulfillment_queued", now],
        ["fulfillment_acknowledged", later],
      ]);
    });

    test("traces a linked incident and its resolution once", async () => {
      const { snapshot, attemptId } = await issued();
      const incident: SettlingDecision = {
        kind: "incident",
        reason: "late_payment",
        transactionId: "timeline-late",
      };
      await port.applyNotice({
        eventId: "timeline-late-event",
        receivedAt: now,
        attemptId,
        decision: incident,
      });
      await port.applyReconciliation({ attemptId, decidedAt: now, decision: incident });
      const [recorded] = await port.listIncidents({ limit: 1 });
      if (!recorded) throw new Error("expected an incident");
      await port.resolveIncident({ incidentId: recorded.incidentId, now });
      await port.resolveIncident({ incidentId: recorded.incidentId, now });
      const entries = await port.getOrderTimeline(snapshot.orderId);
      expect(entries.map(({ kind, reason }) => [kind, reason])).toEqual([
        ["attempt_reserved", null],
        ["charge_issued", null],
        ["incident_recorded", "late_payment"],
        ["incident_resolved", "late_payment"],
      ]);
    });

    test("keeps a single active attempt per order", async () => {
      const snapshot = order();
      expect(await reserve(snapshot)).toMatchObject({ reserved: true });
      expect(await reserve(snapshot)).toEqual({ reserved: false, reason: "active_attempt" });
    });

    test("limits push sends to one phone inside the window", async () => {
      for (let i = 0; i < 3; i++) {
        expect(await reserve(order(), "push", { phoneKey: "phone-1" })).toMatchObject({ reserved: true });
      }
      expect(await reserve(order(), "push", { phoneKey: "phone-1" })).toEqual({
        reserved: false,
        reason: "push_limit",
      });
      expect(await reserve(order(), "push", { phoneKey: "phone-2" })).toMatchObject({ reserved: true });
    });

    // A limit counts the window that ends at each reservation: crossing a multiple of the window
    // does not reset it.
    const edge = now.getTime() + minutes(10);
    const pushAt = (ms: number, phoneKey = "phone-edge") => {
      const when = new Date(edge + ms);
      return port.reserveCharge({
        snapshot: order(),
        channel: "push",
        phoneKey,
        pushLimit: { max: 3, windowMs: minutes(10) },
        expiresAt: new Date(when.getTime() + minutes(10)),
        now: when,
      });
    };

    test("limits push sends across a window boundary", async () => {
      for (let i = 0; i < 3; i++) expect(await pushAt(-1)).toMatchObject({ reserved: true });
      expect(await pushAt(1)).toEqual({ reserved: false, reason: "push_limit" });
    });

    test("lets a push through once the window has passed", async () => {
      for (let i = 0; i < 3; i++) expect(await pushAt(0)).toMatchObject({ reserved: true });
      expect(await pushAt(minutes(10) - 1)).toEqual({ reserved: false, reason: "push_limit" });
      expect(await pushAt(minutes(10))).toMatchObject({ reserved: true });
    });

    test("limits concurrent push sends to one phone", async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => pushAt(0, "phone-race")));
      expect(results.filter((result) => result.reserved)).toHaveLength(3);
    });

    test("limits the store across a window boundary", async () => {
      // The store's own window is an hour: its edge is a multiple of that, not of the push window.
      const storeEdge = now.getTime() + minutes(60);
      const storeAt = (ms: number) => {
        const when = new Date(storeEdge + ms);
        return port.reserveCharge({
          snapshot: order(),
          channel: "qr",
          storeLimit: { max: 2, windowMs: minutes(60) },
          expiresAt: new Date(when.getTime() + minutes(10)),
          now: when,
        });
      };
      expect(await storeAt(-1)).toMatchObject({ reserved: true });
      expect(await storeAt(-1)).toMatchObject({ reserved: true });
      expect(await storeAt(1)).toEqual({ reserved: false, reason: "store_limit" });
      // A charge exactly one window after them no longer counts them.
      expect(await storeAt(minutes(60) - 1)).toMatchObject({ reserved: true });
      expect(await storeAt(minutes(60))).toMatchObject({ reserved: true });
    });

    test("limits concurrent store charges", async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          port.reserveCharge({
            snapshot: order(),
            channel: "qr",
            storeLimit: { max: 3, windowMs: minutes(60) },
            expiresAt: new Date(now.getTime() + minutes(10)),
            now,
          }),
        ),
      );
      expect(results.filter((result) => result.reserved)).toHaveLength(3);
    });

    test("limits the charges of the whole store inside the window", async () => {
      const limited = (snapshot: OrderSnapshot) =>
        port.reserveCharge({
          snapshot,
          channel: "qr",
          storeLimit: { max: 2, windowMs: minutes(60) },
          expiresAt: new Date(now.getTime() + minutes(10)),
          now,
        });
      expect(await limited(order())).toMatchObject({ reserved: true });
      expect(await limited(order())).toMatchObject({ reserved: true });
      expect(await limited(order())).toEqual({ reserved: false, reason: "store_limit" });
      // A refused reservation does not use up the window.
      expect(await limited(order())).toEqual({ reserved: false, reason: "store_limit" });
    });

    test("refuses a store limit it cannot count", async () => {
      await expect(
        port.reserveCharge({
          snapshot: order(),
          channel: "qr",
          storeLimit: { max: 0, windowMs: minutes(60) },
          expiresAt: new Date(now.getTime() + minutes(10)),
          now,
        }),
      ).rejects.toThrow(/store limit/);
    });

    test("refuses to charge a paid or a cancelled order", async () => {
      const { snapshot, attemptId } = await issued();
      await port.applyNotice({
        eventId: "evt-paid",
        receivedAt: now,
        attemptId,
        decision: confirm("tx-paid"),
      });
      expect(await reserve({ ...snapshot, version: 2 })).toEqual({
        reserved: false,
        reason: "order_already_paid",
      });
      expect(await reserve(order({ cancelled: true }))).toEqual({
        reserved: false,
        reason: "order_cancelled",
      });
    });

    test("a newer version of the order cancels the older attempt", async () => {
      const { snapshot, attemptId } = await issued();
      const newer = await reserve({ ...snapshot, version: 2 });
      expect(newer).toMatchObject({ reserved: true, attempt: { orderVersion: 2 } });
      expect(await port.findAttempt({ attemptId })).toMatchObject({ cancelled: true, state: "cancelled" });
    });

    test("applies a notice once, with the confirmation and the fulfillment order", async () => {
      const { attemptId } = await issued();
      const decision = confirm("tx-1");
      expect(await port.applyNotice({ eventId: "evt-1", receivedAt: now, attemptId, decision })).toBe(
        "confirmed",
      );
      expect(await port.applyNotice({ eventId: "evt-1", receivedAt: now, attemptId, decision })).toBe(
        "duplicate",
      );
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toEqual([
        expect.objectContaining({ transactionId: "tx-1", amount: 15000 }),
      ]);
    });

    test("confirms only a pending attempt", async () => {
      const { attemptId } = await issued();
      await port.recordChargeFailed({ attemptId });
      expect(
        await port.applyNotice({ eventId: "evt-2", receivedAt: now, attemptId, decision: confirm("tx-2") }),
      ).toBe("not_pending");
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toEqual([]);
    });

    test("confirms an order only once and keeps a second payment as an incident", async () => {
      const { attemptId } = await issued();
      await port.applyNotice({ eventId: "evt-a", receivedAt: now, attemptId, decision: confirm("tx-a") });
      expect(
        await port.applyNotice({ eventId: "evt-b", receivedAt: now, attemptId, decision: confirm("tx-b") }),
      ).toBe("duplicate_payment");
      expect(await port.applyReconciliation({ attemptId, decidedAt: now, decision: confirm("tx-a") })).toBe(
        "already_confirmed",
      );
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toHaveLength(1);
    });

    test("records an incident without confirming", async () => {
      const { snapshot, attemptId } = await issued();
      const incident: SettlingDecision = { kind: "incident", reason: "amount_short", transactionId: "tx-i" };
      expect(
        await port.applyNotice({ eventId: "evt-i", receivedAt: now, attemptId, decision: incident }),
      ).toBe("incident");
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBeNull();
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toEqual([]);
    });

    test("lists the incidents the store must resolve", async () => {
      const { snapshot, attemptId } = await issued();
      const later = new Date(now.getTime() + 1_000);
      await port.applyNotice({
        eventId: "evt-li",
        receivedAt: now,
        attemptId,
        decision: { kind: "incident", reason: "amount_short", transactionId: "tx-li" },
      });
      await port.recordNotice({
        eventId: "evt-lu",
        receivedAt: later,
        incident: { reason: "unknown_attempt", transactionId: "tx-lu" },
      });
      const listed = await port.listIncidents({ limit: 10 });
      expect(
        listed.map(({ reason, orderId, attemptId: attempt, transactionId, recordedAt }) => ({
          reason,
          orderId,
          attemptId: attempt,
          transactionId,
          recordedAt,
        })),
      ).toEqual([
        {
          reason: "amount_short",
          orderId: snapshot.orderId,
          attemptId,
          transactionId: "tx-li",
          recordedAt: now,
        },
        {
          reason: "unknown_attempt",
          orderId: null,
          attemptId: null,
          transactionId: "tx-lu",
          recordedAt: later,
        },
      ]);
      // Each incident has its own id, which the store passes back to resolve it.
      expect(new Set(listed.map((incident) => incident.incidentId)).size).toBe(2);
      expect(await port.listIncidents({ limit: 1 })).toHaveLength(1);
      await expect(port.listIncidents({ limit: 0 })).rejects.toThrow(/limit/);
    });

    test("hands out each pending incident until it is resolved", async () => {
      for (const tx of ["tx-p1", "tx-p2"]) {
        await port.recordNotice({
          eventId: `evt-${tx}`,
          receivedAt: now,
          incident: { reason: "unknown_attempt", transactionId: tx },
        });
      }
      const [first, second] = await port.listIncidents({ limit: 10 });
      if (!first || !second) throw new Error("two incidents expected");
      await port.resolveIncident({ incidentId: first.incidentId, now });
      await port.resolveIncident({ incidentId: first.incidentId, now });
      expect(await port.listIncidents({ limit: 10 })).toEqual([second]);
    });

    test("lists incidents recorded at the same moment", async () => {
      // A reconciliation pass records all its incidents with one time: none may hide behind another.
      for (const tx of ["tx-t1", "tx-t2", "tx-t3"]) {
        await port.recordNotice({
          eventId: `evt-${tx}`,
          receivedAt: now,
          incident: { reason: "unknown_attempt", transactionId: tx },
        });
      }
      // Registered last but stamped earlier: the list follows registration, not the caller's clock.
      await port.recordNotice({
        eventId: "evt-tx-t0",
        receivedAt: new Date(now.getTime() - 1_000),
        incident: { reason: "unknown_attempt", transactionId: "tx-t0" },
      });
      const seen: string[] = [];
      for (let turn = 0; turn < 4; turn++) {
        const [next] = await port.listIncidents({ limit: 1 });
        if (!next) break;
        seen.push(next.transactionId ?? "");
        await port.resolveIncident({ incidentId: next.incidentId, now });
      }
      expect(seen).toEqual(["tx-t1", "tx-t2", "tx-t3", "tx-t0"]);
      expect(await port.listIncidents({ limit: 1 })).toEqual([]);
    });

    test("records one incident per transaction", async () => {
      const { attemptId } = await issued();
      await port.applyNotice({
        eventId: "evt-o1",
        receivedAt: now,
        attemptId,
        decision: { kind: "incident", reason: "amount_short", transactionId: "tx-one" },
      });
      // The same money seen again, under another notice id, is not a second incident.
      expect(
        await port.recordNotice({
          eventId: "evt-o2",
          receivedAt: now,
          incident: { reason: "unknown_attempt", transactionId: "tx-one" },
        }),
      ).toBe("duplicate");
      expect(await port.listIncidents({ limit: 10 })).toHaveLength(1);
      // The reconciler reaching the same incident decision is not a second one either.
      await expect(
        port.applyReconciliation({
          attemptId,
          decidedAt: now,
          decision: { kind: "incident", reason: "amount_short", transactionId: "tx-one" },
        }),
      ).resolves.toBe("duplicate");
      expect(await port.listIncidents({ limit: 10 })).toHaveLength(1);
    });

    test("resolves the unknown-charge incident of a payment confirmed later", async () => {
      // The notice found no attempt and kept the money aside; the reconciler then matched it.
      await port.recordNotice({
        eventId: "evt-uc",
        receivedAt: now,
        incident: { reason: "unknown_attempt", transactionId: "tx-uc" },
      });
      const { snapshot, attemptId } = await issued();
      expect(await port.applyReconciliation({ attemptId, decidedAt: now, decision: confirm("tx-uc") })).toBe(
        "confirmed",
      );
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBe("tx-uc");
      expect(await port.listIncidents({ limit: 10 })).toEqual([]);
      const timeline = await port.getOrderTimeline(snapshot.orderId);
      expect(timeline.slice(-2).map(({ kind, reason }) => [kind, reason])).toEqual([
        ["payment_confirmed", null],
        ["incident_resolved", "unknown_attempt"],
      ]);
    });

    test("never confirms the attempt of an older version", async () => {
      const { snapshot, attemptId } = await issued();
      expect(await reserve({ ...snapshot, version: 2 })).toMatchObject({ reserved: true });
      expect(
        await port.applyNotice({
          eventId: "evt-old",
          receivedAt: now,
          attemptId,
          decision: confirm("tx-old"),
        }),
      ).toBe("not_pending");
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBeNull();
    });

    test("retains a later discrepancy without offering the confirmed payment for refund", async () => {
      const { snapshot, attemptId } = await issued();
      const transactionId = "tx-confirmed-before-discrepancy";
      const record = (eventId: string, decision: SettlingDecision) =>
        port.applyNotice({ eventId, receivedAt: now, attemptId, decision });
      expect(await record("evt-confirmed", confirm(transactionId))).toBe("confirmed");
      expect(
        await record("evt-discrepancy", {
          kind: "incident",
          reason: "notice_and_query_mismatch",
          transactionId,
        }),
      ).toBe("incident");
      const second = "tx-second-payment";
      expect(
        await record("evt-second-payment", {
          kind: "incident",
          reason: "duplicate_payment",
          transactionId: second,
        }),
      ).toBe("incident");

      const timeline = await port.getOrderTimeline(snapshot.orderId);
      expect(timeline.filter(({ kind }) => kind === "payment_confirmed")).toHaveLength(1);
      expect(timeline).toContainEqual(
        expect.objectContaining({ kind: "incident_recorded", reason: "notice_and_query_mismatch" }),
      );
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBe(transactionId);
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toEqual([
        { orderId: snapshot.orderId, transactionId, amount: snapshot.total },
      ]);
      // A confirmed transaction must be filtered before the limit is applied.
      for (const limit of [1, 10]) {
        expect(await port.listIncidents({ limit })).toMatchObject([
          { transactionId: second, reason: "duplicate_payment" },
        ]);
      }
    });

    test("stops offering a disputed payment for refund once the interleaved confirmation commits", async () => {
      const { snapshot, attemptId } = await issued();
      const transactionId = "tx-confirmed-after-discrepancy";
      // The verifier is ready to confirm. Hold its decision until the other notice is observed.
      const ready = Promise.withResolvers<void>();
      const confirmation = ready.promise.then(() =>
        port.applyNotice({
          eventId: "evt-confirmation",
          receivedAt: now,
          attemptId,
          decision: confirm(transactionId),
        }),
      );
      try {
        expect(
          await port.applyNotice({
            eventId: "evt-interleaved-discrepancy",
            receivedAt: now,
            attemptId,
            decision: { kind: "incident", reason: "notice_and_query_mismatch", transactionId },
          }),
        ).toBe("incident");
        expect(await port.confirmedTransactionId(snapshot.orderId)).toBeNull();
        expect(await port.listIncidents({ limit: 10 })).toMatchObject([
          { transactionId, reason: "notice_and_query_mismatch" },
        ]);
      } finally {
        ready.resolve();
        await confirmation;
      }
      expect(await confirmation).toBe("confirmed");
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBe(transactionId);
      const timeline = await port.getOrderTimeline(snapshot.orderId);
      expect(timeline.filter(({ kind }) => kind === "payment_confirmed")).toHaveLength(1);
      expect(timeline).toContainEqual(
        expect.objectContaining({ kind: "incident_recorded", reason: "notice_and_query_mismatch" }),
      );
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toEqual([
        { orderId: snapshot.orderId, transactionId, amount: snapshot.total },
      ]);
      expect(await port.listIncidents({ limit: 10 })).toEqual([]);
    });

    test("keeps distinct order and charge identifiers with trailing spaces", async () => {
      const plain = order();
      const spaced = order({ orderId: (plain.orderId + " ") as OrderId });
      const first = await issued(plain, "charge-key");
      const reserved = await reserve(spaced);
      expect(reserved).toMatchObject({ reserved: true });
      if (!reserved.reserved) throw new Error("The spaced identifier was not reserved");
      const second = { attemptId: reserved.attempt.attemptId, chargeId: "charge-key " };
      await port.recordChargeIssued(second);
      expect(await port.findAttempt({ orderId: plain.orderId })).toMatchObject({
        attemptId: first.attemptId,
      });
      expect(await port.findAttempt({ orderId: spaced.orderId })).toMatchObject({
        attemptId: second.attemptId,
      });
      expect(await port.findAttempt({ chargeId: first.chargeId })).toMatchObject({
        attemptId: first.attemptId,
      });
      expect(await port.findAttempt({ chargeId: second.chargeId })).toMatchObject({
        attemptId: second.attemptId,
      });
      expect(
        await port.applyReconciliation({
          attemptId: first.attemptId,
          decidedAt: now,
          decision: confirm("tx-key"),
        }),
      ).toBe("confirmed");
      expect(
        await port.applyReconciliation({
          attemptId: second.attemptId,
          decidedAt: now,
          decision: confirm("tx-key "),
        }),
      ).toBe("confirmed");
      expect(await port.confirmedTransactionId(plain.orderId)).toBe("tx-key");
      expect(await port.confirmedTransactionId(spaced.orderId)).toBe("tx-key ");
    });

    test("a cancelled order cancels its active attempt", async () => {
      const { snapshot, attemptId } = await issued();
      expect(await reserve({ ...snapshot, cancelled: true })).toEqual({
        reserved: false,
        reason: "order_cancelled",
      });
      expect(await port.findAttempt({ attemptId })).toMatchObject({ cancelled: true });
    });

    test("a definite rejection lets the order be charged again", async () => {
      const { snapshot, attemptId } = await issued();
      await port.recordChargeFailed({ attemptId });
      expect(await reserve(snapshot)).toMatchObject({ reserved: true });
    });

    test("a refused push send still cancels the attempt of the older version", async () => {
      for (let i = 0; i < 3; i++) await reserve(order(), "push", { phoneKey: "phone-r" });
      const { snapshot, attemptId } = await issued();
      expect(await reserve({ ...snapshot, version: 2 }, "push", { phoneKey: "phone-r" })).toEqual({
        reserved: false,
        reason: "push_limit",
      });
      expect(await port.findAttempt({ attemptId })).toMatchObject({ cancelled: true });
    });

    test("refuses a push limit it cannot count", async () => {
      const limit = { max: 3, windowMs: minutes(10) };
      const base = { channel: "push" as const, expiresAt: new Date(now.getTime() + minutes(10)), now };
      await expect(port.reserveCharge({ ...base, snapshot: order(), pushLimit: limit })).rejects.toThrow();
      await expect(
        port.reserveCharge({ ...base, snapshot: order(), phoneKey: "p", pushLimit: { max: 3, windowMs: 0 } }),
      ).rejects.toThrow();
      await expect(
        port.reserveCharge({ ...base, snapshot: order(), phoneKey: "p", pushLimit: { max: 0, windowMs: 1 } }),
      ).rejects.toThrow();
    });

    test("records issued, uncertain and failed charges and finds the attempt each way", async () => {
      const { snapshot, attemptId, chargeId } = await issued();
      expect(await port.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued", chargeId });
      expect(await port.findAttempt({ chargeId })).toMatchObject({ attemptId });
      expect(await port.findAttempt({ orderId: snapshot.orderId })).toMatchObject({ attemptId });
      expect(await port.findAttempt({ attemptId: "missing" as AttemptId })).toBeUndefined();

      const other = await reserve(order());
      if (!other.reserved) throw new Error("not reserved");
      await port.recordChargeUncertain({ attemptId: other.attempt.attemptId });
      expect(await port.findAttempt({ attemptId: other.attempt.attemptId })).toMatchObject({
        state: "charge_uncertain",
      });
      // Paid and failed attempts have nothing left to reconcile here. A replaced charge can still be paid.
      const paid = await issued();
      await port.applyNotice({
        eventId: "evt-r",
        receivedAt: now,
        attemptId: paid.attemptId,
        decision: confirm("tx-r"),
      });
      const failed = await issued();
      await port.recordChargeFailed({ attemptId: failed.attemptId });
      const replaced = await issued();
      await reserve({ ...replaced.snapshot, version: 2 });
      const reconcile = await port.listAttemptsToReconcile({ now, graceMs: minutes(30) });
      expect(reconcile.map((a) => a.attemptId).sort()).toEqual(
        [attemptId, other.attempt.attemptId, replaced.attemptId].sort(),
      );
    });

    test("lists eligible pending attempts within the recovery window", async () => {
      const held = await reserve(order());
      if (!held.reserved) throw new Error("not reserved");
      const list = async (at: Date, pendingBefore?: Date) =>
        (
          await port.listAttemptsToReconcile({
            now: at,
            graceMs: minutes(30),
            ...(pendingBefore ? { pendingBefore } : {}),
          })
        ).map((attempt) => attempt.attemptId);
      const eligibility = new Date(now.getTime() + minutes(1));
      expect(await list(eligibility)).toEqual([]);
      expect(await list(eligibility, new Date(now.getTime() - 1))).toEqual([]);
      expect(await list(eligibility, now)).toEqual([held.attempt.attemptId]);
      const cutoff = held.attempt.expiresAt.getTime() + minutes(60);
      expect(await list(new Date(cutoff - 1), now)).toEqual([held.attempt.attemptId]);
      expect(await list(new Date(cutoff), now)).toEqual([]);
    });

    test("lists a replaced attempt only within the reconciliation grace", async () => {
      const snapshot = order();
      const held = await reserve(snapshot);
      if (!held.reserved) throw new Error("not reserved");
      expect(await reserve({ ...snapshot, version: 2 })).toMatchObject({ reserved: true });
      const cutoff = held.attempt.expiresAt.getTime() + minutes(30);
      const list = (at: number) => port.listAttemptsToReconcile({ now: new Date(at), graceMs: minutes(30) });
      expect(await list(cutoff - 1)).toMatchObject([
        { attemptId: held.attempt.attemptId, state: "cancelled", chargeId: null },
      ]);
      expect(await list(cutoff)).toEqual([]);
    });

    test("confirms a pending attempt with its recovered charge exactly once", async () => {
      const snapshot = order();
      const held = await reserve(snapshot);
      if (!held.reserved) throw new Error("not reserved");
      const input = {
        attemptId: held.attempt.attemptId,
        decidedAt: new Date(now.getTime() + minutes(1)),
        decision: confirm("tx-recovered"),
        recoveredChargeId: "chg-recovered",
      };
      expect(await port.applyReconciliation(input)).toBe("confirmed");
      expect(await port.findAttempt({ chargeId: input.recoveredChargeId })).toMatchObject({
        attemptId: input.attemptId,
        state: "paid",
      });
      expect(await port.applyReconciliation(input)).toBe("already_confirmed");
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBe("tx-recovered");
      expect(
        await port.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now: input.decidedAt }),
      ).toMatchObject([{ orderId: snapshot.orderId, transactionId: "tx-recovered" }]);
    });

    test("does not confirm a pending attempt without a recovered charge", async () => {
      const snapshot = order();
      const held = await reserve(snapshot);
      if (!held.reserved) throw new Error("not reserved");
      const { attemptId } = held.attempt;
      expect(
        await port.applyReconciliation({ attemptId, decidedAt: now, decision: confirm("tx-no-charge") }),
      ).toBe("not_pending");
      expect(await port.confirmedTransactionId(snapshot.orderId)).toBeNull();
      expect(await port.findAttempt({ attemptId })).toMatchObject({ state: "pending", chargeId: null });
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now })).toEqual([]);
    });

    test("an uncertain attempt still blocks a new charge until it expires", async () => {
      const snapshot = order();
      const first = await reserve(snapshot);
      if (!first.reserved) throw new Error("not reserved");
      await port.recordChargeUncertain({ attemptId: first.attempt.attemptId });
      expect(await reserve(snapshot)).toEqual({ reserved: false, reason: "active_attempt" });
      const later = new Date(now.getTime() + minutes(11));
      expect(
        await port.reserveCharge({
          snapshot,
          channel: "qr",
          expiresAt: new Date(later.getTime() + minutes(10)),
          now: later,
        }),
      ).toMatchObject({ reserved: true });
    });

    test("records a notice that settles nothing once, and consumes its id", async () => {
      expect(await port.recordNotice({ eventId: "evt-n", receivedAt: now })).toBe("recorded");
      expect(await port.recordNotice({ eventId: "evt-n", receivedAt: now })).toBe("duplicate");
      const { attemptId } = await issued();
      expect(
        await port.applyNotice({ eventId: "evt-n", receivedAt: now, attemptId, decision: confirm("tx-n") }),
      ).toBe("duplicate");
      expect(await port.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued" });
    });

    test("leaves an attempt expired beyond the grace out of reconciliation", async () => {
      const { snapshot, attemptId } = await issued();
      const expiry = now.getTime() + minutes(10);
      // A new checkout after the expiry retires the first attempt as expired.
      await port.reserveCharge({
        snapshot,
        channel: "qr",
        expiresAt: new Date(expiry + minutes(20)),
        now: new Date(expiry + 1),
      });
      const listed = async (ms: number) =>
        (await port.listAttemptsToReconcile({ now: new Date(expiry + ms), graceMs: minutes(30) })).map(
          (attempt) => attempt.attemptId,
        );
      expect(await listed(minutes(29))).toContain(attemptId);
      expect(await listed(minutes(31))).not.toContain(attemptId);
    });

    test("hands out an unacknowledged order again after its lease", async () => {
      const { snapshot, attemptId } = await issued();
      await port.applyNotice({ eventId: "evt-l", receivedAt: now, attemptId, decision: confirm("tx-l") });
      const at = (ms: number) => new Date(now.getTime() + ms);
      const take = (ms: number) => port.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now: at(ms) });
      expect(await take(0)).toEqual([expect.objectContaining({ transactionId: "tx-l" })]);
      expect(await port.findAttempt({ attemptId })).toMatchObject({ state: "fulfillment_queued" });
      expect(await take(500)).toEqual([]);
      expect(await take(1_500)).toEqual([expect.objectContaining({ transactionId: "tx-l" })]);
      await port.acknowledgeFulfillment({ orderId: snapshot.orderId, now: at(1_600) });
      expect(await take(10_000)).toEqual([]);
    });

    test("hands out each fulfillment order exactly once", async () => {
      for (const tx of ["tx-f1", "tx-f2", "tx-f3"]) {
        const { attemptId } = await issued();
        await port.applyNotice({ eventId: `evt-${tx}`, receivedAt: now, attemptId, decision: confirm(tx) });
      }
      const [a, b] = await Promise.all([
        port.takeFulfillmentOrders({ limit: 2, leaseMs: 60_000, now }),
        port.takeFulfillmentOrders({ limit: 2, leaseMs: 60_000, now }),
      ]);
      const taken = [...a, ...b].map((f) => f.transactionId).sort();
      expect(taken).toEqual(["tx-f1", "tx-f2", "tx-f3"]);
      expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now })).toEqual([]);
    });
  });
}
