-- The guarantees live in the database: a second confirmation, a replayed notice or a second
-- active attempt is rejected by a constraint, not by the application remembering to check.

CREATE TABLE pagaqr_attempts (
  attempt_id    text        PRIMARY KEY,
  order_id      text        NOT NULL,
  order_version integer     NOT NULL CHECK (order_version >= 1),
  amount        bigint      NOT NULL CHECK (amount > 0),
  channel       text        NOT NULL CHECK (channel IN ('qr', 'push')),
  state         text        NOT NULL CHECK (state IN ('pending', 'charge_issued', 'charge_uncertain', 'paid', 'fulfillment_queued', 'expired')),
  charge_id     text        UNIQUE,
  expires_at    timestamptz NOT NULL,
  cancelled     boolean     NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- One attempt in flight per order: a second one waits until the first resolves or expires.
CREATE UNIQUE INDEX pagaqr_attempts_one_active
  ON pagaqr_attempts (order_id)
  WHERE state IN ('pending', 'charge_issued', 'charge_uncertain') AND NOT cancelled;

-- A notice is applied once: its id is the key.
CREATE TABLE pagaqr_events (
  event_id    text        PRIMARY KEY,
  received_at timestamptz NOT NULL
);

-- One confirmation per order, and a transaction confirms at most one order.
CREATE TABLE pagaqr_confirmations (
  order_id       text        PRIMARY KEY,
  attempt_id     text        NOT NULL REFERENCES pagaqr_attempts (attempt_id),
  transaction_id text        NOT NULL UNIQUE,
  amount         bigint      NOT NULL CHECK (amount > 0),
  confirmed_at   timestamptz NOT NULL
);

-- An incident never confirms nor fulfils an order; it is kept for the owner to review.
CREATE TABLE pagaqr_incidents (
  incident_id    bigserial   PRIMARY KEY,
  attempt_id     text,
  transaction_id text,
  reason         text        NOT NULL,
  recorded_at    timestamptz NOT NULL
);
