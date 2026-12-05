import { randomUUID } from "node:crypto";
import type { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import type {
  ApplyResult,
  AttemptId,
  Centavos,
  Channel,
  ChargeAttempt,
  FulfillmentOrder,
  IncidentReason,
  OrderId,
  OrderTimelineEntry,
  PaymentIncident,
  PaymentState,
  PersistencePort,
  ReserveChargeResult,
  SettlingDecision,
} from "pagaqr";
import {
  BOOL,
  check,
  get,
  indexed,
  type Item,
  N,
  next,
  num,
  pad,
  partition,
  type Plan,
  put,
  putRevision,
  run,
  S,
  str,
  type Table,
  type Write,
} from "./store.js";
import { assertTableName, TTL_ATTRIBUTE } from "./table.js";

// The table holds one item per fact, each under its own key. Every write that touches an order
// rewrites the order's head item on the condition that it is still the revision that was read: the
// head is the order's exclusion key, and two writers of one order can never both commit.
const HEAD = "HEAD";
const ACTIVE: ReadonlySet<PaymentState> = new Set(["pending", "charge_issued", "charge_uncertain"]);
const DAY_SECONDS = 86_400;

export interface DynamoPersistenceOptions {
  /** The store's own client, already configured with its region and credentials. */
  readonly client: DynamoDBClient;
  /** The table `createTable` prepared. */
  readonly tableName: string;
  /**
   * Prepended to every key, so several stores, or several environments, can share one table
   * without ever reading each other's items. Empty by default.
   */
  readonly keyPrefix?: string;
  /** How many items each page of a read asks for. DynamoDB's own page limit by default. */
  readonly pageSize?: number;
}

interface Attempt {
  attemptId: AttemptId;
  orderId: OrderId;
  orderVersion: number;
  amount: Centavos;
  channel: Channel;
  state: PaymentState;
  chargeId: string | null;
  phoneKey: string | null;
  expiresAt: number;
  createdAt: number;
  cancelled: boolean;
  /** An incident names this attempt: it is never listed for reconciliation again. */
  incident: boolean;
}

interface Head {
  readonly orderId: OrderId;
  readonly rev: number | undefined;
  tseq: number;
  active: string | undefined;
  paidTx: string | undefined;
  attempts: string[];
}

const isWholeLimit = (limit: { readonly max: number; readonly windowMs: number }) =>
  Number.isSafeInteger(limit.max) &&
  limit.max >= 1 &&
  Number.isSafeInteger(limit.windowMs) &&
  limit.windowMs >= 1;

/** The item without its index keys: it leaves every listing of the index. */
function unlisted(item: Item): Item {
  const rest = { ...item };
  delete rest["gsi1pk"];
  delete rest["gsi1sk"];
  return rest;
}

const toAttempt = (a: Attempt): ChargeAttempt => ({
  attemptId: a.attemptId,
  orderId: a.orderId,
  orderVersion: a.orderVersion,
  amount: a.amount,
  channel: a.channel,
  state: a.state,
  chargeId: a.chargeId,
  expiresAt: new Date(a.expiresAt),
  createdAt: new Date(a.createdAt),
  cancelled: a.cancelled,
});

/** The pagaqr persistence on the store's own DynamoDB client, over the table `createTable` prepared. */
export function createDynamoPersistence(options: DynamoPersistenceOptions): PersistencePort {
  assertTableName(options.tableName);
  const pageSize = options.pageSize;
  if (pageSize !== undefined && (!Number.isSafeInteger(pageSize) || pageSize < 1))
    throw new Error("The page size must be a positive whole number");
  const t: Table = {
    client: options.client,
    name: options.tableName,
    prefix: options.keyPrefix ?? "",
    pageSize,
  };
  const key = (kind: string, id: string) => `${t.prefix}${kind}#${id}`;

  // --- Orders -------------------------------------------------------------------------------

  async function readHead(orderId: OrderId): Promise<Head> {
    const item = await get(t, key("O", orderId), HEAD);
    return {
      orderId,
      rev: item === undefined ? undefined : num(item, "rev"),
      tseq: item === undefined ? 0 : (num(item, "tseq") ?? 0),
      active: item === undefined ? undefined : str(item, "active"),
      paidTx: item === undefined ? undefined : str(item, "paidTx"),
      attempts: (item?.["attempts"]?.L ?? []).flatMap((value) => (value.S === undefined ? [] : [value.S])),
    };
  }

  /** The writes of one order: its head, at the revision read, and the timeline entries it adds. */
  class OrderWrites {
    private readonly entries: Item[] = [];
    constructor(readonly head: Head) {}

    trace(
      kind: OrderTimelineEntry["kind"],
      at: Date,
      extra: { channel?: Channel; amount?: number; orderVersion?: number; reason?: string } = {},
    ): void {
      this.head.tseq += 1;
      this.entries.push({
        pk: S(key("O", this.head.orderId)),
        // The random tail keeps every entry its own item; the sequence alone gives the order.
        sk: S(`T#${pad(this.head.tseq)}#${randomUUID()}`),
        kind: S(kind),
        at: N(at.getTime()),
        ...(extra.channel === undefined ? {} : { channel: S(extra.channel) }),
        ...(extra.amount === undefined ? {} : { amount: N(extra.amount) }),
        ...(extra.orderVersion === undefined ? {} : { orderVersion: N(extra.orderVersion) }),
        ...(extra.reason === undefined ? {} : { reason: S(extra.reason) }),
      });
    }

    writes(): Write[] {
      const head = this.head;
      const item: Item = {
        pk: S(key("O", head.orderId)),
        sk: S(HEAD),
        tseq: N(head.tseq),
        attempts: { L: head.attempts.map(S) },
        ...(head.active === undefined ? {} : { active: S(head.active) }),
        ...(head.paidTx === undefined ? {} : { paidTx: S(head.paidTx) }),
      };
      return [
        putRevision(t, item, head.rev),
        ...this.entries.map((entry) => put(t, entry, "attribute_not_exists(pk)")),
      ];
    }
  }

  // --- Attempts -----------------------------------------------------------------------------

  async function readAttempt(attemptId: string): Promise<Attempt | undefined> {
    const item = await get(t, key("A", attemptId), "A");
    if (item === undefined) return undefined;
    return {
      attemptId: attemptId as AttemptId,
      orderId: (str(item, "orderId") ?? "") as OrderId,
      orderVersion: num(item, "orderVersion") ?? 0,
      amount: (num(item, "amount") ?? 0) as Centavos,
      channel: str(item, "channel") as Channel,
      state: str(item, "state") as PaymentState,
      chargeId: str(item, "chargeId") ?? null,
      phoneKey: str(item, "phoneKey") ?? null,
      expiresAt: num(item, "expiresAt") ?? 0,
      createdAt: num(item, "createdAt") ?? 0,
      cancelled: item["cancelled"]?.BOOL === true,
      incident: item["incident"]?.BOOL === true,
    };
  }

  /**
   * The order's head, then the attempt, both read consistently. The head is read first: a later
   * change to the attempt also moves the head, so the head's condition catches it.
   */
  async function readAttemptWithOrder(
    attemptId: string,
  ): Promise<{ head: Head; attempt: Attempt } | undefined> {
    const known = await readAttempt(attemptId);
    if (known === undefined) return undefined;
    const head = await readHead(known.orderId);
    const attempt = await readAttempt(attemptId);
    return attempt === undefined ? undefined : { head, attempt };
  }

  /** Paid or already named by an incident, an attempt has nothing left to reconcile. */
  const reconcilable = (a: Attempt) => !a.incident && a.state !== "paid" && a.state !== "fulfillment_queued";

  function writeAttempt(a: Attempt, isNew = false): Write {
    const item: Item = {
      pk: S(key("A", a.attemptId)),
      sk: S("A"),
      orderId: S(a.orderId),
      orderVersion: N(a.orderVersion),
      amount: N(a.amount),
      channel: S(a.channel),
      state: S(a.state),
      expiresAt: N(a.expiresAt),
      createdAt: N(a.createdAt),
      cancelled: BOOL(a.cancelled),
      incident: BOOL(a.incident),
      ...(a.chargeId === null ? {} : { chargeId: S(a.chargeId) }),
      ...(a.phoneKey === null ? {} : { phoneKey: S(a.phoneKey) }),
      ...(reconcilable(a)
        ? { gsi1pk: S(`${t.prefix}REC`), gsi1sk: S(`${pad(a.createdAt)}#${a.attemptId}`) }
        : {}),
    };
    return put(t, item, isNew ? "attribute_not_exists(pk)" : "attribute_exists(pk)");
  }

  // --- Incidents ----------------------------------------------------------------------------

  /**
   * The writes that keep money aside as an incident, or none if this transaction already is one
   * (or, with `onlyUnconfirmed`, already confirmed an order). One incident per transaction.
   */
  async function incident(
    attemptId: AttemptId | null,
    transactionId: string | null,
    reason: IncidentReason,
    at: Date,
    onlyUnconfirmed = false,
  ): Promise<{ kept: boolean; writes: Write[] }> {
    const writes: Write[] = [];
    if (transactionId !== null) {
      if (onlyUnconfirmed) {
        if ((await get(t, key("X", transactionId), "CONF")) !== undefined) return { kept: false, writes };
        writes.push(check(t, key("X", transactionId), "CONF", "attribute_not_exists(pk)"));
      }
      if ((await get(t, key("X", transactionId), "INC")) !== undefined) return { kept: false, writes: [] };
    }
    const found = attemptId === null ? undefined : await readAttemptWithOrder(attemptId);
    const seq = await next(t, "SEQ");
    const incidentId = String(seq);
    if (transactionId !== null) {
      writes.push(
        put(
          t,
          { pk: S(key("X", transactionId)), sk: S("INC"), incidentId: S(incidentId) },
          "attribute_not_exists(pk)",
        ),
      );
    }
    writes.push(
      put(
        t,
        {
          pk: S(key("I", incidentId)),
          sk: S("I"),
          reason: S(reason),
          at: N(at.getTime()),
          ...(attemptId === null ? {} : { attemptId: S(attemptId) }),
          ...(found === undefined ? {} : { orderId: S(found.attempt.orderId) }),
          ...(transactionId === null ? {} : { transactionId: S(transactionId) }),
          gsi1pk: S(`${t.prefix}INC`),
          gsi1sk: S(pad(seq)),
        },
        "attribute_not_exists(pk)",
      ),
    );
    if (found !== undefined) {
      const order = new OrderWrites(found.head);
      order.trace("incident_recorded", at, { reason });
      writes.push(...order.writes(), writeAttempt({ ...found.attempt, incident: true }));
    }
    return { kept: true, writes };
  }

  // --- Settlement ---------------------------------------------------------------------------

  async function settle(
    attemptId: AttemptId,
    decision: SettlingDecision,
    at: Date,
    recoveredChargeId: string | undefined,
    eventId: string | undefined,
  ): Promise<Plan<ApplyResult>> {
    const writes: Write[] = [];
    if (eventId !== undefined) {
      // A notice is applied once: its id is consumed in the same transaction as its effect.
      if ((await get(t, key("E", eventId), "E")) !== undefined) return { writes: [], result: "duplicate" };
      writes.push(
        put(t, { pk: S(key("E", eventId)), sk: S("E"), at: N(at.getTime()) }, "attribute_not_exists(pk)"),
      );
    }
    const keep = async (
      attempt: AttemptId | null,
      reason: IncidentReason,
      result: ApplyResult,
      onlyUnconfirmed = false,
    ): Promise<Plan<ApplyResult>> => {
      const kept = await incident(attempt, decision.transactionId ?? null, reason, at, onlyUnconfirmed);
      return { writes: [...writes, ...kept.writes], result: kept.kept ? result : "duplicate" };
    };
    if (decision.kind === "incident") return keep(attemptId, decision.reason, "incident");

    const tx = decision.transactionId;
    const found = await readAttemptWithOrder(attemptId);
    const charge = recoveredChargeId ?? null;
    const confirmation = await get(t, key("X", tx), "CONF");
    const chargeOwner = charge === null ? undefined : await get(t, key("C", charge), "C");
    const ownerId = chargeOwner === undefined ? undefined : str(chargeOwner, "attemptId");
    if (found !== undefined) {
      const { head, attempt } = found;
      const confirmable =
        !attempt.cancelled &&
        (attempt.state === "charge_issued" ||
          attempt.state === "charge_uncertain" ||
          (attempt.state === "pending" && charge !== null)) &&
        (charge === null || attempt.chargeId === null || attempt.chargeId === charge);
      if (
        confirmable &&
        head.paidTx === undefined &&
        confirmation === undefined &&
        (ownerId === undefined || ownerId === attemptId)
      ) {
        const linked = attempt.chargeId === null && charge !== null;
        const paid: Attempt = { ...attempt, state: "paid", chargeId: attempt.chargeId ?? charge };
        if (head.active === attemptId) head.active = undefined;
        head.paidTx = tx;
        const order = new OrderWrites(head);
        order.trace("payment_confirmed", at, { amount: decision.amount });
        const extra: Write[] = [
          writeAttempt(paid),
          put(
            t,
            { pk: S(key("X", tx)), sk: S("CONF"), orderId: S(attempt.orderId), attemptId: S(attemptId) },
            "attribute_not_exists(pk)",
          ),
          // The order to deliver is written with its confirmation, and lent by lease.
          put(
            t,
            {
              pk: S(key("F", attempt.orderId)),
              sk: S("F"),
              rev: N(1),
              attemptId: S(attemptId),
              transactionId: S(tx),
              amount: N(decision.amount),
              createdAt: N(at.getTime()),
              gsi1pk: S(`${t.prefix}FUL`),
              gsi1sk: S(`${pad(at.getTime())}#${attempt.orderId}`),
            },
            "attribute_not_exists(pk)",
          ),
        ];
        if (linked && charge !== null) {
          extra.push(
            put(
              t,
              { pk: S(key("C", charge)), sk: S("C"), attemptId: S(attemptId) },
              "attribute_not_exists(pk)",
            ),
          );
        }
        // A notice that found no attempt kept this money aside. It now belongs to this order.
        const guard = await get(t, key("X", tx), "INC");
        const keptId = guard === undefined ? undefined : str(guard, "incidentId");
        const kept = keptId === undefined ? undefined : await get(t, key("I", keptId), "I");
        if (
          kept !== undefined &&
          str(kept, "reason") === "unknown_attempt" &&
          kept["resolvedAt"] === undefined
        ) {
          const rest = unlisted(kept);
          extra.push(
            put(
              t,
              { ...rest, resolvedAt: N(at.getTime()) },
              "attribute_exists(pk) AND attribute_not_exists(resolvedAt)",
            ),
          );
          order.trace("incident_resolved", at, { reason: "unknown_attempt" });
        }
        return { writes: [...writes, ...order.writes(), ...extra], result: "confirmed" };
      }
    }
    if (charge !== null) {
      const conflict =
        (found !== undefined && found.attempt.chargeId !== null && found.attempt.chargeId !== charge) ||
        (ownerId !== undefined && ownerId !== attemptId);
      // A conflicting association is not evidence about the actual attempt.
      if (conflict) return keep(null, "unknown_attempt", "unknown_attempt", true);
    }
    const confirmed = found?.head.paidTx;
    // The attempt expired, failed or was cancelled, and the money arrived anyway: never discarded.
    if (confirmed === undefined) return keep(attemptId, "late_payment", "not_pending");
    if (confirmed === tx) return { writes, result: "already_confirmed" };
    return keep(attemptId, "duplicate_payment", "duplicate_payment");
  }

  // --- Limits -------------------------------------------------------------------------------

  /** A sliding window: the reservation times still inside it, read at the revision they were. */
  async function readWindow(id: string, now: number, windowMs: number) {
    const item = await get(t, key("W", id), "W");
    const times = (item?.["times"]?.L ?? [])
      .map((value) => Number(value.N))
      .filter((time) => time > now - windowMs);
    return { id, rev: item === undefined ? undefined : num(item, "rev"), times };
  }

  function writeWindow(
    window: { id: string; rev: number | undefined; times: number[] },
    windowMs: number,
  ): Write {
    const last = Math.max(...window.times);
    return putRevision(
      t,
      {
        pk: S(key("W", window.id)),
        sk: S("W"),
        times: { L: window.times.map(N) },
        // Cleanup only: the count above is always read against the caller's clock.
        [TTL_ATTRIBUTE]: N(Math.ceil((last + windowMs) / 1000) + DAY_SECONDS),
      },
      window.rev,
    );
  }

  // --- Fulfillment --------------------------------------------------------------------------

  async function lend(orderId: OrderId, now: Date, leaseMs: number): Promise<FulfillmentOrder | undefined> {
    return run(t, async (): Promise<Plan<FulfillmentOrder | undefined>> => {
      const item = await get(t, key("F", orderId), "F");
      if (item === undefined || item["acknowledgedAt"] !== undefined)
        return { writes: [], result: undefined };
      const leaseUntil = num(item, "leaseUntil");
      if (leaseUntil !== undefined && leaseUntil > now.getTime()) return { writes: [], result: undefined };
      const writes: Write[] = [
        putRevision(
          t,
          {
            ...item,
            leaseUntil: N(now.getTime() + leaseMs),
            takenAt: item["takenAt"] ?? N(now.getTime()),
          },
          num(item, "rev"),
        ),
      ];
      const found = await readAttemptWithOrder(str(item, "attemptId") ?? "");
      if (found !== undefined && found.attempt.state === "paid") {
        const order = new OrderWrites(found.head);
        order.trace("fulfillment_queued", now);
        writes.push(...order.writes(), writeAttempt({ ...found.attempt, state: "fulfillment_queued" }));
      }
      return {
        writes,
        result: {
          orderId,
          transactionId: str(item, "transactionId") ?? "",
          amount: (num(item, "amount") ?? 0) as Centavos,
        },
      };
    });
  }

  // --- The port -----------------------------------------------------------------------------

  return {
    async getOrderTimeline(orderId): Promise<readonly OrderTimelineEntry[]> {
      const items = await partition(t, key("O", orderId), "T#");
      return items.map((item) => {
        const amount = num(item, "amount");
        const version = num(item, "orderVersion");
        return {
          kind: str(item, "kind") as OrderTimelineEntry["kind"],
          occurredAt: new Date(num(item, "at") ?? 0),
          channel: (str(item, "channel") ?? null) as Channel | null,
          amount: amount === undefined ? null : (amount as Centavos),
          orderVersion: version ?? null,
          reason: (str(item, "reason") ?? null) as OrderTimelineEntry["reason"],
        };
      });
    },

    reserveCharge(input): Promise<ReserveChargeResult> {
      const { snapshot } = input;
      const limit = input.channel === "push" ? input.pushLimit : undefined;
      if (limit !== undefined) {
        if (input.phoneKey === undefined)
          return Promise.reject(new Error("A push limit needs the phone key it counts"));
        if (!isWholeLimit(limit))
          return Promise.reject(new Error("A push limit needs a positive whole max and window"));
      }
      const storeLimit = input.storeLimit;
      if (storeLimit !== undefined && !isWholeLimit(storeLimit))
        return Promise.reject(new Error("A store limit needs a positive whole max and window"));
      const now = input.now.getTime();
      return run(t, async (): Promise<Plan<ReserveChargeResult>> => {
        const head = await readHead(snapshot.orderId);
        const order = new OrderWrites(head);
        const current = head.active === undefined ? undefined : await readAttempt(head.active);
        let active =
          current !== undefined && ACTIVE.has(current.state) && !current.cancelled ? current : undefined;
        const changed: Write[] = [];
        // Writes that stand even when the reservation is refused below.
        const refuse = (reason: Exclude<ReserveChargeResult, { reserved: true }>["reason"]) => ({
          writes: changed.length === 0 ? [] : [...order.writes(), ...changed],
          result: { reserved: false as const, reason },
        });
        const retire = (attempt: Attempt, state: PaymentState, cancelled: boolean) => {
          changed.push(writeAttempt({ ...attempt, state, cancelled }));
          head.active = undefined;
          active = undefined;
        };
        // A cancelled order, or a newer version of it, cancels the active attempt.
        if (snapshot.cancelled) {
          if (active !== undefined) {
            retire(active, "cancelled", true);
            order.trace("attempt_cancelled", input.now, { reason: "order_cancelled" });
          }
          return refuse("order_cancelled");
        }
        if (head.paidTx !== undefined) return refuse("order_already_paid");
        if (active !== undefined && active.orderVersion < snapshot.version) {
          retire(active, "cancelled", true);
          order.trace("attempt_cancelled", input.now, { reason: "order_changed" });
        }
        // An attempt past its expiry, by the caller's clock, no longer blocks.
        if (active !== undefined && active.expiresAt <= now) {
          retire(active, "expired", false);
          order.trace("attempt_expired", input.now);
        }
        const windows: Write[] = [];
        if (limit !== undefined && input.phoneKey !== undefined) {
          const window = await readWindow(`P#${input.phoneKey}`, now, limit.windowMs);
          if (window.times.length >= limit.max) return refuse("push_limit");
          window.times.push(now);
          windows.push(writeWindow(window, limit.windowMs));
        }
        if (storeLimit !== undefined) {
          const window = await readWindow("S", now, storeLimit.windowMs);
          if (window.times.length >= storeLimit.max) return refuse("store_limit");
          window.times.push(now);
          windows.push(writeWindow(window, storeLimit.windowMs));
        }
        // The order already has its one active attempt.
        if (active !== undefined) return refuse("active_attempt");
        const attempt: Attempt = {
          attemptId: randomUUID() as AttemptId,
          orderId: snapshot.orderId,
          orderVersion: snapshot.version,
          amount: snapshot.total,
          channel: input.channel,
          state: "pending",
          chargeId: null,
          phoneKey: input.phoneKey ?? null,
          expiresAt: input.expiresAt.getTime(),
          createdAt: now,
          cancelled: false,
          incident: false,
        };
        head.active = attempt.attemptId;
        head.attempts.push(attempt.attemptId);
        order.trace("attempt_reserved", input.now, {
          channel: attempt.channel,
          amount: attempt.amount,
          orderVersion: attempt.orderVersion,
        });
        return {
          writes: [...order.writes(), ...changed, writeAttempt(attempt, true), ...windows],
          result: { reserved: true, attempt: toAttempt(attempt) },
        };
      });
    },

    async recordChargeIssued(input): Promise<void> {
      await run(t, async (): Promise<Plan<void>> => {
        const found = await readAttemptWithOrder(input.attemptId);
        const none = { writes: [], result: undefined };
        if (found === undefined) return none;
        const { head, attempt } = found;
        if (attempt.state !== "pending" && attempt.state !== "charge_uncertain") return none;
        const owner = await get(t, key("C", input.chargeId), "C");
        if (owner !== undefined && str(owner, "attemptId") !== input.attemptId)
          throw new Error("The charge already belongs to another attempt");
        const order = new OrderWrites(head);
        order.trace("charge_issued", new Date());
        return {
          writes: [
            ...order.writes(),
            writeAttempt({ ...attempt, state: "charge_issued", chargeId: input.chargeId }),
            put(
              t,
              { pk: S(key("C", input.chargeId)), sk: S("C"), attemptId: S(input.attemptId) },
              "attribute_not_exists(pk) OR attemptId = :attempt",
              { ":attempt": S(input.attemptId) },
            ),
          ],
          result: undefined,
        };
      });
    },

    async recordChargeUncertain(input): Promise<void> {
      await run(t, async (): Promise<Plan<void>> => {
        const found = await readAttemptWithOrder(input.attemptId);
        if (found === undefined || found.attempt.state !== "pending")
          return { writes: [], result: undefined };
        const order = new OrderWrites(found.head);
        order.trace("charge_uncertain", new Date());
        return {
          writes: [...order.writes(), writeAttempt({ ...found.attempt, state: "charge_uncertain" })],
          result: undefined,
        };
      });
    },

    /** A definite rejection: no charge exists, so the attempt ends and the order may be charged again. */
    async recordChargeFailed(input): Promise<void> {
      await run(t, async (): Promise<Plan<void>> => {
        const found = await readAttemptWithOrder(input.attemptId);
        if (found === undefined || !ACTIVE.has(found.attempt.state)) return { writes: [], result: undefined };
        if (found.head.active === input.attemptId) found.head.active = undefined;
        const order = new OrderWrites(found.head);
        order.trace("charge_failed", new Date());
        return {
          writes: [...order.writes(), writeAttempt({ ...found.attempt, state: "expired" })],
          result: undefined,
        };
      });
    },

    async findAttempt(query): Promise<ChargeAttempt | undefined> {
      if ("attemptId" in query) {
        const attempt = await readAttempt(query.attemptId);
        return attempt === undefined ? undefined : toAttempt(attempt);
      }
      if ("chargeId" in query) {
        const owner = await get(t, key("C", query.chargeId), "C");
        const attemptId = owner === undefined ? undefined : str(owner, "attemptId");
        const attempt = attemptId === undefined ? undefined : await readAttempt(attemptId);
        return attempt === undefined ? undefined : toAttempt(attempt);
      }
      const head = await readHead(query.orderId);
      const attempts = (await Promise.all(head.attempts.map(readAttempt))).filter(
        (attempt): attempt is Attempt => attempt !== undefined,
      );
      // The current attempt wins: the active one, then the newest version, then the newest.
      const live = (a: Attempt) => (ACTIVE.has(a.state) && !a.cancelled ? 1 : 0);
      attempts.sort(
        (a, b) => live(b) - live(a) || b.orderVersion - a.orderVersion || b.createdAt - a.createdAt,
      );
      const [current] = attempts;
      return current === undefined ? undefined : toAttempt(current);
    },

    async listAttemptsToReconcile(input): Promise<readonly ChargeAttempt[]> {
      const now = input.now.getTime();
      const graceStart = now - input.graceMs;
      // Keep one more grace window to retire a pending orphan after the grace elapses.
      const pendingExpiryFloor = now - 2 * input.graceMs;
      const pendingBefore = input.pendingBefore?.getTime();
      const eligible = (a: Attempt) =>
        reconcilable(a) &&
        (a.cancelled
          ? a.expiresAt > graceStart
          : a.state === "charge_issued" ||
            a.state === "charge_uncertain" ||
            (a.state === "expired" && a.expiresAt <= now && a.expiresAt > graceStart) ||
            (a.state === "pending" &&
              pendingBefore !== undefined &&
              a.createdAt <= pendingBefore &&
              a.expiresAt > pendingExpiryFloor));
      const listed: Attempt[] = [];
      const seen = new Set<string>();
      for await (const page of indexed(t, "REC")) {
        const ids = page
          .map(({ pk }) => pk.slice(key("A", "").length))
          .filter((id) => !seen.has(id) && seen.add(id));
        for (const attempt of await Promise.all(ids.map(readAttempt))) {
          if (attempt !== undefined && eligible(attempt)) listed.push(attempt);
        }
      }
      listed.sort((a, b) => a.createdAt - b.createdAt || (a.attemptId < b.attemptId ? -1 : 1));
      return listed.map(toAttempt);
    },

    async confirmedTransactionId(orderId): Promise<string | null> {
      return (await readHead(orderId)).paidTx ?? null;
    },

    /** The notice id is recorded once; a replay changes nothing. */
    applyNotice(input): Promise<ApplyResult> {
      return run(t, () =>
        settle(input.attemptId, input.decision, input.receivedAt, undefined, input.eventId),
      );
    },

    recordNotice(input): Promise<"recorded" | "duplicate"> {
      return run(t, async (): Promise<Plan<"recorded" | "duplicate">> => {
        if ((await get(t, key("E", input.eventId), "E")) !== undefined)
          return { writes: [], result: "duplicate" };
        const consumed = put(
          t,
          { pk: S(key("E", input.eventId)), sk: S("E"), at: N(input.receivedAt.getTime()) },
          "attribute_not_exists(pk)",
        );
        if (input.incident === undefined) return { writes: [consumed], result: "recorded" };
        // Money already confirmed is not the store's to refund, even if the notice found no attempt.
        const kept = await incident(
          null,
          input.incident.transactionId,
          input.incident.reason,
          input.receivedAt,
          true,
        );
        return { writes: [consumed, ...kept.writes], result: kept.kept ? "recorded" : "duplicate" };
      });
    },

    applyReconciliation(input): Promise<ApplyResult> {
      return run(t, () =>
        settle(input.attemptId, input.decision, input.decidedAt, input.recoveredChargeId, undefined),
      );
    },

    async listIncidents(input): Promise<readonly PaymentIncident[]> {
      if (!Number.isSafeInteger(input.limit) || input.limit < 1) {
        throw new TypeError("The incident limit must be a positive whole number");
      }
      const listed: PaymentIncident[] = [];
      const seen = new Set<string>();
      for await (const page of indexed(t, "INC")) {
        const ids = page
          .map(({ pk }) => pk.slice(key("I", "").length))
          .filter((id) => !seen.has(id) && seen.add(id));
        const items = await Promise.all(ids.map((id) => get(t, key("I", id), "I")));
        for (const [n, item] of items.entries()) {
          // The index may still list an incident already resolved: its own item decides.
          if (item === undefined || item["resolvedAt"] !== undefined) continue;
          // A confirmed transaction is no refund candidate; it is skipped before the limit counts it.
          const transactionId = str(item, "transactionId");
          if (transactionId !== undefined && (await get(t, key("X", transactionId), "CONF")) !== undefined)
            continue;
          listed.push({
            incidentId: ids[n] ?? "",
            reason: str(item, "reason") as IncidentReason,
            orderId: (str(item, "orderId") ?? null) as OrderId | null,
            attemptId: (str(item, "attemptId") ?? null) as AttemptId | null,
            transactionId: str(item, "transactionId") ?? null,
            recordedAt: new Date(num(item, "at") ?? 0),
          });
          if (listed.length === input.limit) return listed;
        }
      }
      return listed;
    },

    async resolveIncident(input): Promise<void> {
      if (!/^[1-9]\d{0,17}$/.test(input.incidentId)) throw new TypeError("Unknown incident id");
      await run(t, async (): Promise<Plan<void>> => {
        const item = await get(t, key("I", input.incidentId), "I");
        // Resolving twice keeps the first resolution.
        if (item === undefined || item["resolvedAt"] !== undefined) return { writes: [], result: undefined };
        const rest = unlisted(item);
        const writes: Write[] = [
          put(
            t,
            { ...rest, resolvedAt: N(input.now.getTime()) },
            "attribute_exists(pk) AND attribute_not_exists(resolvedAt)",
          ),
        ];
        const attemptId = str(item, "attemptId");
        const found = attemptId === undefined ? undefined : await readAttemptWithOrder(attemptId);
        if (found !== undefined) {
          const order = new OrderWrites(found.head);
          order.trace("incident_resolved", input.now, { reason: str(item, "reason") ?? "" });
          writes.push(...order.writes());
        }
        return { writes, result: undefined };
      });
    },

    async takeFulfillmentOrders(input): Promise<readonly FulfillmentOrder[]> {
      const taken: FulfillmentOrder[] = [];
      const seen = new Set<string>();
      if (input.limit < 1) return taken;
      // In the order they were confirmed. Another consumer's order is skipped, not waited on.
      for await (const page of indexed(t, "FUL")) {
        for (const { pk } of page) {
          const orderId = pk.slice(key("F", "").length) as OrderId;
          if (seen.has(orderId)) continue;
          seen.add(orderId);
          const lent = await lend(orderId, input.now, input.leaseMs);
          if (lent !== undefined) taken.push(lent);
          if (taken.length === input.limit) return taken;
        }
      }
      return taken;
    },

    async acknowledgeFulfillment(input): Promise<void> {
      await run(t, async (): Promise<Plan<void>> => {
        const item = await get(t, key("F", input.orderId), "F");
        if (item === undefined || item["acknowledgedAt"] !== undefined)
          return { writes: [], result: undefined };
        const rest = unlisted(item);
        const order = new OrderWrites(await readHead(input.orderId));
        order.trace("fulfillment_acknowledged", input.now);
        return {
          writes: [
            putRevision(t, { ...rest, acknowledgedAt: N(input.now.getTime()) }, num(item, "rev")),
            ...order.writes(),
          ],
          result: undefined,
        };
      });
    },
  };
}

export type DynamoPersistence = PersistencePort;
