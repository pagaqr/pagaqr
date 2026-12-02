-- What the Fetch routes keep between requests, shared by every instance of the store: the QR of
-- an order until it expires, and the phones seen in a session during the last hour. Sessions and
-- phones are stored only as keyed hashes.

CREATE TABLE pagaqr_qr_material (
  order_id   text        PRIMARY KEY,
  charge_id  text        NOT NULL,
  payload    text        NOT NULL,
  image      text,
  expires_at timestamptz NOT NULL
);

CREATE TABLE pagaqr_session_phones (
  session_key text        NOT NULL,
  phone_key   text        NOT NULL,
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (session_key, phone_key)
);
