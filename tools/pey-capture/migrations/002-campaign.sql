CREATE TABLE capture_campaigns (
    campaign_id text PRIMARY KEY,
    opens_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    closed_at timestamptz,
    CHECK (expires_at > opens_at AND expires_at <= opens_at + interval '24 hours')
);

ALTER TABLE capture_notices ADD CONSTRAINT capture_notices_campaign_fk
    FOREIGN KEY (campaign_id) REFERENCES capture_campaigns (campaign_id);
