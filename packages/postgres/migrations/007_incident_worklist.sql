-- The incidents become the store's work list: each one is resolved by writing its resolution, so
-- the incident history itself stays insert-only. A transaction is at most one incident, whichever
-- path saw it first, so the same money is never refunded twice. The phones of the route sessions
-- are pruned by age, whatever the session.

CREATE TABLE pagaqr_incident_resolutions (
  incident_id bigint      PRIMARY KEY REFERENCES pagaqr_incidents (incident_id),
  resolved_at timestamptz NOT NULL
);

CREATE UNIQUE INDEX pagaqr_incidents_one_per_transaction ON pagaqr_incidents (transaction_id)
  WHERE transaction_id IS NOT NULL;

CREATE INDEX pagaqr_session_phones_observed ON pagaqr_session_phones (observed_at);
