-- Keep the original authenticated receipt independently of the record that applies its settlement.
CREATE TABLE pagaqr_notice_receipts (
  event_id       text        PRIMARY KEY,
  received_at    timestamptz NOT NULL,
  body_sha256    text        NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
  transaction_id text,
  charge_id      text
);

CREATE INDEX pagaqr_notice_receipts_by_charge ON pagaqr_notice_receipts (charge_id);
CREATE INDEX pagaqr_notice_receipts_by_transaction ON pagaqr_notice_receipts (transaction_id);
CREATE INDEX pagaqr_confirmations_recent ON pagaqr_confirmations (confirmed_at DESC, order_id);

REVOKE UPDATE, DELETE, TRUNCATE ON pagaqr_notice_receipts FROM PUBLIC;
