-- Charges the whole store starts per fixed window, counted inside the transaction that reserves.

CREATE TABLE pagaqr_store_counters (
  window_start timestamptz PRIMARY KEY,
  charges      integer     NOT NULL CHECK (charges > 0)
);
