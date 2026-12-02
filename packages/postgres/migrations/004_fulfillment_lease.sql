-- An order to fulfil is lent to its consumer for a while and closed by an acknowledgement: if the
-- consumer stops before acknowledging, the order is handed out again when its lease runs out.

ALTER TABLE pagaqr_fulfillments ADD COLUMN lease_until timestamptz;
ALTER TABLE pagaqr_fulfillments ADD COLUMN acknowledged_at timestamptz;
