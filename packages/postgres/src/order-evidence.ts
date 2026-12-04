import { createHash } from "node:crypto";
import { centavos } from "pagaqr";
import type { OrderId, OrderTimelineEntry } from "pagaqr";
import type { Pool } from "pg";

type EvidenceTimelineRow = Omit<OrderTimelineEntry, "occurredAt" | "amount"> & {
  occurredAt: string;
  amount: string | null;
};

interface EvidenceRow {
  readonly known: boolean;
  readonly timeline: EvidenceTimelineRow[];
  readonly receipts: {
    eventId: string;
    transactionId: string | null;
    chargeId: string | null;
    receivedAt: string;
    bodySha256: string;
    processing: "received" | "recorded";
    eventRecordedAt: string | null;
  }[];
  readonly confirmation: {
    attemptId: string;
    transactionId: string;
    amount: string;
    confirmedAt: string;
  } | null;
  readonly fulfillment: {
    queuedAt: string;
    acknowledgedAt: string | null;
  } | null;
  readonly incidents: {
    incidentId: string;
    attemptId: string | null;
    transactionId: string | null;
    reason: string;
    recordedAt: string;
    resolvedAt: string | null;
  }[];
}

function exactAmount(value: string) {
  const amount = centavos(Number(value));
  if (!amount.ok) throw new Error("The amount in the order evidence is invalid");
  return amount.value;
}

const optionalDate = (value: string | null) => (value === null ? null : new Date(value));

/** Admin evidence of one order. The store scopes the operator before any lookup takes place. */
export async function exportOrderEvidence(
  pool: Pool,
  orderId: OrderId,
  authorize: (orderId: OrderId) => boolean | Promise<boolean>,
) {
  if (!(await authorize(orderId))) return undefined;

  // One SQL snapshot and an explicit projection avoid exporting a half-settled payment or new private columns.
  const { rows } = await pool.query<EvidenceRow>(
    `WITH attempts AS (
       SELECT attempt_id, charge_id FROM pagaqr_attempts WHERE order_id = $1
     ), confirmation AS (
       SELECT attempt_id, transaction_id, amount, confirmed_at FROM pagaqr_confirmations WHERE order_id = $1
     )
     SELECT EXISTS (SELECT 1 FROM attempts) AS known,
       COALESCE((SELECT json_agg(json_build_object(
         'kind', t.kind, 'occurredAt', t.occurred_at, 'channel', t.channel, 'amount', t.amount::text,
         'orderVersion', t.order_version, 'reason', t.reason
       ) ORDER BY t.entry_id) FROM pagaqr_order_timeline t WHERE t.order_id = $1), '[]') AS timeline,
       COALESCE((SELECT json_agg(json_build_object(
         'eventId', r.event_id, 'transactionId', r.transaction_id, 'chargeId', r.charge_id,
         'receivedAt', r.received_at, 'bodySha256', r.body_sha256,
         'processing', CASE WHEN e.event_id IS NULL THEN 'received' ELSE 'recorded' END,
         'eventRecordedAt', e.received_at
       ) ORDER BY r.received_at, r.event_id)
       FROM pagaqr_notice_receipts r
       LEFT JOIN pagaqr_events e ON e.event_id = r.event_id AND e.receipt_sha256 = r.body_sha256
       WHERE r.charge_id IN (SELECT charge_id FROM attempts)
          OR r.transaction_id IN (SELECT transaction_id FROM confirmation)), '[]') AS receipts,
       (SELECT json_build_object(
          'attemptId', c.attempt_id, 'transactionId', c.transaction_id,
          'amount', c.amount::text, 'confirmedAt', c.confirmed_at
       ) FROM confirmation c) AS confirmation,
       (SELECT json_build_object('queuedAt', f.created_at, 'acknowledgedAt', f.acknowledged_at)
        FROM pagaqr_fulfillments f WHERE f.order_id = $1) AS fulfillment,
       COALESCE((SELECT json_agg(json_build_object(
         'incidentId', i.incident_id::text, 'attemptId', i.attempt_id, 'transactionId', i.transaction_id,
         'reason', i.reason, 'recordedAt', i.recorded_at, 'resolvedAt', resolution.resolved_at
       ) ORDER BY i.incident_id)
       FROM pagaqr_incidents i LEFT JOIN pagaqr_incident_resolutions resolution USING (incident_id)
       WHERE i.attempt_id IN (SELECT attempt_id FROM attempts)
          OR i.transaction_id IN (SELECT transaction_id FROM confirmation)), '[]') AS incidents`,
    [orderId],
  );
  const row = rows[0];
  if (!row?.known) return undefined;

  const evidence = {
    formatVersion: 1 as const,
    orderId,
    timeline: row.timeline.map((item) => ({
      ...item,
      occurredAt: new Date(item.occurredAt),
      amount: item.amount === null ? null : exactAmount(item.amount),
    })),
    receipts: row.receipts.map((item) => ({
      ...item,
      receivedAt: new Date(item.receivedAt),
      eventRecordedAt: optionalDate(item.eventRecordedAt),
    })),
    confirmation: row.confirmation && {
      ...row.confirmation,
      amount: exactAmount(row.confirmation.amount),
      confirmedAt: new Date(row.confirmation.confirmedAt),
    },
    fulfillment: row.fulfillment && {
      queuedAt: new Date(row.fulfillment.queuedAt),
      acknowledgedAt: optionalDate(row.fulfillment.acknowledgedAt),
    },
    incidents: row.incidents.map((item) => ({
      ...item,
      recordedAt: new Date(item.recordedAt),
      resolvedAt: optionalDate(item.resolvedAt),
    })),
  };
  return {
    evidence,
    integrity: {
      algorithm: "sha256" as const,
      sha256: createHash("sha256").update(JSON.stringify(evidence)).digest("hex"),
    },
  };
}
