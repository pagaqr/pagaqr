CREATE TABLE IF NOT EXISTS capture_notices (
    campaign_id text NOT NULL,
    webhook_id text NOT NULL,
    fingerprint bytea NOT NULL CHECK (octet_length(fingerprint) = 32),
    envelope bytea NOT NULL,
    delivery_count integer NOT NULL DEFAULT 1 CHECK (delivery_count > 0),
    first_received_at timestamptz NOT NULL,
    last_received_at timestamptz NOT NULL,
    PRIMARY KEY (campaign_id, webhook_id)
);

CREATE TABLE IF NOT EXISTS capture_deliveries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    campaign_id text NOT NULL,
    webhook_id text NOT NULL,
    received_at timestamptz NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('stored', 'duplicate', 'anomaly')),
    FOREIGN KEY (campaign_id, webhook_id)
        REFERENCES capture_notices (campaign_id, webhook_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS capture_deliveries_notice_idx ON capture_deliveries (campaign_id, webhook_id);
