// The schema, carried in the package's code so no bundler or serverless host has to ship SQL files.
// MySQL commits each DDL statement on its own, so every statement is idempotent: a preparation
// interrupted halfway is completed by running it again.

export interface Migration {
  readonly name: string;
  readonly statements: readonly string[];
}

// Identifiers compare byte by byte: "ord-A" and "ord-a" are two orders, never one.
const TABLE = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin";
const ACTIVE = "('pending', 'charge_issued', 'charge_uncertain')";
const STATES =
  "('pending', 'charge_issued', 'charge_uncertain', 'paid', 'fulfillment_queued', 'expired', 'cancelled')";
const MONEY = "BIGINT NOT NULL CHECK (amount > 0 AND amount <= 9007199254740991)";

export const MIGRATIONS: readonly Migration[] = [
  {
    name: "001_initial",
    statements: [
      // One attempt in flight per order: the generated key is the order only while the attempt is
      // active, and a unique index admits any number of NULLs.
      `CREATE TABLE IF NOT EXISTS pagaqr_attempts (
        attempt_id      VARCHAR(64)  NOT NULL PRIMARY KEY,
        order_id        VARCHAR(255) NOT NULL,
        order_version   INT          NOT NULL CHECK (order_version >= 1),
        amount          ${MONEY},
        channel         VARCHAR(8)   NOT NULL CHECK (channel IN ('qr', 'push')),
        state           VARCHAR(24)  NOT NULL CHECK (state IN ${STATES}),
        charge_id       VARCHAR(255) NULL,
        phone_key       VARCHAR(255) NULL,
        expires_at      DATETIME(3)  NOT NULL,
        cancelled       BOOLEAN      NOT NULL DEFAULT FALSE,
        created_at      DATETIME(3)  NOT NULL,
        active_order_id VARCHAR(255) GENERATED ALWAYS AS
          (CASE WHEN state IN ${ACTIVE} AND NOT cancelled THEN order_id END) STORED,
        UNIQUE KEY pagaqr_attempts_one_active (active_order_id),
        UNIQUE KEY pagaqr_attempts_charge (charge_id),
        KEY pagaqr_attempts_order (order_id),
        KEY pagaqr_attempts_phone_created (phone_key, created_at),
        KEY pagaqr_attempts_created (created_at)
      ) ${TABLE}`,
      // A notice is applied once: its id is the key.
      `CREATE TABLE IF NOT EXISTS pagaqr_events (
        event_id    VARCHAR(255) NOT NULL PRIMARY KEY,
        received_at DATETIME(3)  NOT NULL
      ) ${TABLE}`,
      // One confirmation per order, and a transaction confirms at most one order.
      `CREATE TABLE IF NOT EXISTS pagaqr_confirmations (
        confirmation_id BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
        order_id        VARCHAR(255) NOT NULL,
        attempt_id      VARCHAR(64)  NOT NULL,
        transaction_id  VARCHAR(255) NOT NULL,
        amount          ${MONEY},
        confirmed_at    DATETIME(3)  NOT NULL,
        UNIQUE KEY pagaqr_confirmations_one_per_order (order_id),
        UNIQUE KEY pagaqr_confirmations_transaction (transaction_id),
        KEY pagaqr_confirmations_attempt (attempt_id),
        CONSTRAINT pagaqr_confirmations_attempt_fk FOREIGN KEY (attempt_id) REFERENCES pagaqr_attempts (attempt_id)
      ) ${TABLE}`,
      // An incident never confirms nor fulfils an order. A transaction is at most one incident.
      `CREATE TABLE IF NOT EXISTS pagaqr_incidents (
        incident_id    BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
        attempt_id     VARCHAR(64)  NULL,
        transaction_id VARCHAR(255) NULL,
        reason         VARCHAR(64)  NOT NULL,
        recorded_at    DATETIME(3)  NOT NULL,
        UNIQUE KEY pagaqr_incidents_one_per_transaction (transaction_id),
        KEY pagaqr_incidents_attempt (attempt_id)
      ) ${TABLE}`,
      // Each incident is resolved by writing its resolution; the incident history stays as it was.
      `CREATE TABLE IF NOT EXISTS pagaqr_incident_resolutions (
        incident_id BIGINT      NOT NULL PRIMARY KEY,
        resolved_at DATETIME(3) NOT NULL,
        CONSTRAINT pagaqr_incident_resolutions_fk FOREIGN KEY (incident_id) REFERENCES pagaqr_incidents (incident_id)
      ) ${TABLE}`,
      // The order to deliver, written in the same transaction as the confirmation; lent by lease.
      `CREATE TABLE IF NOT EXISTS pagaqr_fulfillments (
        order_id        VARCHAR(255) NOT NULL PRIMARY KEY,
        transaction_id  VARCHAR(255) NOT NULL,
        amount          ${MONEY},
        created_at      DATETIME(3)  NOT NULL,
        taken_at        DATETIME(3)  NULL,
        lease_until     DATETIME(3)  NULL,
        acknowledged_at DATETIME(3)  NULL,
        UNIQUE KEY pagaqr_fulfillments_transaction (transaction_id),
        KEY pagaqr_fulfillments_created (created_at, order_id)
      ) ${TABLE}`,
      // A trace of committed order transitions, read in insertion order.
      `CREATE TABLE IF NOT EXISTS pagaqr_order_timeline (
        entry_id      BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
        order_id      VARCHAR(255) NOT NULL,
        occurred_at   DATETIME(3)  NOT NULL,
        kind          VARCHAR(32)  NOT NULL CHECK (kind IN (
          'attempt_reserved', 'charge_issued', 'charge_uncertain', 'charge_failed',
          'attempt_cancelled', 'attempt_expired', 'payment_confirmed', 'incident_recorded',
          'fulfillment_queued', 'fulfillment_acknowledged', 'incident_resolved')),
        channel       VARCHAR(8)   NULL CHECK (channel IN ('qr', 'push')),
        amount        BIGINT       NULL CHECK (amount > 0 AND amount <= 9007199254740991),
        order_version INT          NULL CHECK (order_version >= 1),
        reason        VARCHAR(64)  NULL,
        KEY pagaqr_order_timeline_insertion (order_id, entry_id)
      ) ${TABLE}`,
      // Rows the transactions lock to take turns: an order, a phone, the store or a transaction.
      // Upserting a row locks it until commit even if it did not exist yet, which a locking read of
      // a missing row would not.
      `CREATE TABLE IF NOT EXISTS pagaqr_locks (
        space    TINYINT UNSIGNED NOT NULL,
        lock_key BINARY(32)       NOT NULL,
        PRIMARY KEY (space, lock_key)
      ) ${TABLE}`,
    ],
  },
];
