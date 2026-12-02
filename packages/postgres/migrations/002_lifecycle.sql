-- The rest of the attempt lifecycle, the push limit and the fulfillment outbox.

ALTER TABLE pagaqr_attempts DROP CONSTRAINT pagaqr_attempts_state_check;
ALTER TABLE pagaqr_attempts ADD CONSTRAINT pagaqr_attempts_state_check
  CHECK (state IN ('pending', 'charge_issued', 'charge_uncertain', 'paid', 'fulfillment_queued', 'expired', 'cancelled'));

-- The phone is never stored: only a keyed hash of it, enough to count sends.
ALTER TABLE pagaqr_attempts ADD COLUMN phone_key text;

-- Push sends per phone key and fixed window, counted inside the transaction that reserves.
CREATE TABLE pagaqr_push_counters (
  phone_key    text        NOT NULL,
  window_start timestamptz NOT NULL,
  sends        integer     NOT NULL CHECK (sends > 0),
  PRIMARY KEY (phone_key, window_start)
);

-- The order to deliver, written in the same transaction as the confirmation; handed out once.
CREATE TABLE pagaqr_fulfillments (
  order_id       text        PRIMARY KEY REFERENCES pagaqr_confirmations (order_id),
  transaction_id text        NOT NULL UNIQUE,
  amount         bigint      NOT NULL CHECK (amount > 0),
  created_at     timestamptz NOT NULL,
  taken_at       timestamptz
);

-- The history is insert-only for everyone but the owner of the tables.
REVOKE UPDATE, DELETE, TRUNCATE ON pagaqr_events, pagaqr_incidents, pagaqr_confirmations FROM PUBLIC;
