-- The send limits count the attempts themselves over a sliding window: a fixed window aligned to
-- the clock let a fourth push through within ten minutes when the sends straddled its edge. The
-- counters it kept are no longer read.

CREATE INDEX pagaqr_attempts_phone_created ON pagaqr_attempts (phone_key, created_at)
  WHERE phone_key IS NOT NULL;
CREATE INDEX pagaqr_attempts_created ON pagaqr_attempts (created_at);

DROP TABLE pagaqr_push_counters;
DROP TABLE pagaqr_store_counters;
