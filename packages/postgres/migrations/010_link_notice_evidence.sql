-- A historic event can exist without evidence of the bytes it applied.
ALTER TABLE pagaqr_events
  ADD COLUMN receipt_sha256 text CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$');
