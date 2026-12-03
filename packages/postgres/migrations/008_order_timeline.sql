-- A trace of committed order transitions, with only the fields the buyer or operator needs.
CREATE TABLE pagaqr_order_timeline (
  entry_id      bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id      text        NOT NULL,
  occurred_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  kind          text        NOT NULL CHECK (kind IN (
    'attempt_reserved', 'charge_issued', 'charge_uncertain', 'charge_failed',
    'attempt_cancelled', 'attempt_expired', 'payment_confirmed', 'incident_recorded',
    'fulfillment_queued', 'fulfillment_acknowledged', 'incident_resolved'
  )),
  channel       text        CHECK (channel IN ('qr', 'push')),
  amount        bigint      CHECK (amount > 0 AND amount <= 9007199254740991),
  order_version integer     CHECK (order_version >= 1),
  reason        text,
  CHECK ((kind = 'attempt_reserved') = (channel IS NOT NULL)),
  CHECK ((kind = 'attempt_reserved') = (order_version IS NOT NULL)),
  CHECK ((kind IN ('attempt_reserved', 'payment_confirmed')) = (amount IS NOT NULL)),
  CHECK ((kind IN ('attempt_cancelled', 'incident_recorded', 'incident_resolved')) = (reason IS NOT NULL)),
  CHECK (CASE
    WHEN kind = 'attempt_cancelled' THEN reason IN ('order_changed', 'order_cancelled')
    WHEN kind IN ('incident_recorded', 'incident_resolved') THEN reason IN (
      'amount_short', 'amount_excess', 'unexpected_fee_or_tip', 'inconsistent_breakdown',
      'notice_and_query_mismatch', 'duplicate_payment', 'late_payment', 'unknown_attempt',
      'account_mismatch', 'unexpected_transaction_kind', 'stale_order_version',
      'inexact_amount', 'breakdown_missing', 'invalid_order_total'
    )
    ELSE reason IS NULL
  END)
);

CREATE INDEX pagaqr_order_timeline_insertion ON pagaqr_order_timeline (order_id, entry_id);
REVOKE UPDATE, DELETE, TRUNCATE ON pagaqr_order_timeline FROM PUBLIC;
