import { escapeIdentifier } from "pg";
import type { Pool } from "pg";

// The store's own table, apart from the SDK's: the store owns its orders, the SDK only reads their snapshot.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS store_orders (
  order_id text PRIMARY KEY,
  version integer NOT NULL CHECK (version >= 1),
  lines jsonb NOT NULL,
  total_centavos bigint NOT NULL CHECK (total_centavos > 0),
  cancelled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The SHA-256 of the buyer session that created the order; never the session itself.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS buyer_session_hash text;
-- When the store delivered the paid order; written once.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS fulfilled_at timestamptz;
-- The immutable terms acceptance of the order at its initial version.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS acceptance jsonb;
-- When the store first made each privacy notice available for the order.
CREATE TABLE IF NOT EXISTS store_privacy_notices (
  order_id text NOT NULL REFERENCES store_orders(order_id),
  notice_version text NOT NULL,
  available_at timestamptz NOT NULL,
  PRIMARY KEY (order_id, notice_version)
);
REVOKE UPDATE, DELETE, TRUNCATE ON store_privacy_notices FROM PUBLIC;
-- Privacy case files belong to the operator, with no grants for the store application.
CREATE TABLE IF NOT EXISTS store_privacy_blocks (
  order_id text PRIMARY KEY REFERENCES store_orders(order_id),
  buyer_session_hash text CHECK (buyer_session_hash ~ '^[a-f0-9]{64}$'),
  case_id uuid NOT NULL UNIQUE,
  blocked_at timestamptz NOT NULL,
  blocked_until timestamptz NOT NULL CHECK (blocked_until > blocked_at),
  retention_basis text NOT NULL DEFAULT 'liability' CHECK (retention_basis IN ('liability', 'legal', 'contract')),
  release_case_id uuid UNIQUE,
  released_at timestamptz,
  released_by name,
  operator_role name NOT NULL DEFAULT current_user,
  purged_at timestamptz,
  CHECK ((purged_at IS NULL) = (buyer_session_hash IS NOT NULL)),
  CHECK (purged_at IS NULL OR purged_at >= blocked_until),
  CHECK ((released_at IS NULL) = (release_case_id IS NULL) AND (released_at IS NULL) = (released_by IS NULL)),
  CHECK (released_at IS NULL OR (released_at >= blocked_until AND retention_basis <> 'liability'))
);
DO $privacy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'store_privacy_blocks'::regclass
      AND conname = 'store_privacy_blocks_purge_after_release'
  ) THEN
    ALTER TABLE store_privacy_blocks ADD CONSTRAINT store_privacy_blocks_purge_after_release
      CHECK (purged_at IS NULL OR retention_basis = 'liability' OR
        (released_at IS NOT NULL AND purged_at >= released_at));
  END IF;
END;
$privacy$;
CREATE INDEX IF NOT EXISTS store_privacy_blocks_due
ON store_privacy_blocks (blocked_until, order_id) WHERE buyer_session_hash IS NOT NULL;
REVOKE ALL ON store_privacy_blocks FROM PUBLIC;
-- Each version of the notice and the order has its own affirmative record.
CREATE TABLE IF NOT EXISTS store_privacy_consents (
  order_id text NOT NULL,
  order_version integer NOT NULL CHECK (order_version >= 1),
  notice_version text NOT NULL,
  purpose text NOT NULL CHECK (purpose = 'send_order_charge'),
  consented_at timestamptz NOT NULL,
  PRIMARY KEY (order_id, order_version, notice_version, purpose),
  FOREIGN KEY (order_id, notice_version) REFERENCES store_privacy_notices(order_id, notice_version)
);
REVOKE UPDATE, DELETE, TRUNCATE ON store_privacy_consents FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_evidence_read_audit (
  operator_role name NOT NULL DEFAULT current_user,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  operation text NOT NULL DEFAULT 'export_order_evidence' CHECK (operation = 'export_order_evidence')
);
REVOKE ALL ON store_evidence_read_audit FROM PUBLIC;
-- The timestamp is checked by the phone route while holding the order row.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS phone_use_ended_at timestamptz;
CREATE TABLE IF NOT EXISTS store_privacy_use_stops (
  order_id text PRIMARY KEY REFERENCES store_orders(order_id),
  case_id uuid NOT NULL UNIQUE,
  stopped_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (reason IN ('revocation', 'opposition')),
  operator_role name NOT NULL DEFAULT current_user
);
REVOKE ALL ON store_privacy_use_stops FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_privacy_corrections (
  case_id uuid PRIMARY KEY,
  order_id text NOT NULL REFERENCES store_orders(order_id),
  corrected_at timestamptz NOT NULL,
  operator_role name NOT NULL DEFAULT current_user
);
REVOKE ALL ON store_privacy_corrections FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_security_reviews (
  case_id uuid PRIMARY KEY,
  signal text NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'review')),
  reason text NOT NULL,
  assigned_queue text,
  reviewed_at timestamptz NOT NULL,
  impact_scope text,
  buyer_advice text,
  operator_role name NOT NULL DEFAULT current_user,
  CHECK ((status = 'open') = (assigned_queue IS NOT NULL))
);
REVOKE ALL ON store_security_reviews FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_security_followups (
  case_id uuid PRIMARY KEY REFERENCES store_security_reviews(case_id),
  corrective_action text NOT NULL,
  verification text NOT NULL,
  verified_at timestamptz NOT NULL,
  operator_role name NOT NULL DEFAULT current_user
);
REVOKE ALL ON store_security_followups FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_privacy_requests (
  case_id uuid PRIMARY KEY,
  order_id text NOT NULL REFERENCES store_orders(order_id),
  right_kind text NOT NULL CHECK (right_kind IN ('access', 'rectification', 'cancellation', 'opposition', 'revocation')),
  received_at timestamptz NOT NULL,
  respond_by timestamptz NOT NULL CHECK (respond_by > received_at),
  decision text,
  reason text,
  decided_at timestamptz,
  communicated_at timestamptz,
  communication_ref uuid,
  operator_role name NOT NULL DEFAULT current_user,
  CHECK ((decision IS NULL) = (reason IS NULL) AND (decision IS NULL) = (decided_at IS NULL)
    AND (decision IS NULL) = (communicated_at IS NULL) AND (decision IS NULL) = (communication_ref IS NULL)),
  CHECK (decided_at IS NULL OR (decided_at >= received_at AND communicated_at >= decided_at))
);
REVOKE ALL ON store_privacy_requests FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_order_support (
  order_id text PRIMARY KEY REFERENCES store_orders(order_id),
  requested_at timestamptz NOT NULL
);
REVOKE UPDATE, DELETE, TRUNCATE ON store_order_support FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_refund_reviews (
  case_id uuid PRIMARY KEY,
  order_id text NOT NULL UNIQUE REFERENCES store_orders(order_id),
  amount bigint NOT NULL CHECK (amount > 0),
  requested_by name NOT NULL,
  requested_at timestamptz NOT NULL,
  approved_by name,
  approved_at timestamptz,
  resolved_by name,
  resolved_at timestamptz,
  outcome text CHECK (outcome IN ('returned', 'declined')),
  receipt_ref uuid UNIQUE,
  CHECK ((approved_by IS NULL) = (approved_at IS NULL) AND (approved_at IS NULL OR approved_at >= requested_at)),
  CHECK ((resolved_by IS NULL) = (resolved_at IS NULL) AND (resolved_at IS NULL) = (outcome IS NULL)
    AND (outcome IS NULL) = (receipt_ref IS NULL)),
  CHECK (resolved_at IS NULL OR (approved_at IS NOT NULL AND resolved_at >= approved_at))
);
REVOKE ALL ON store_refund_reviews FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_payment_ledger_refs (
  order_id text PRIMARY KEY REFERENCES store_orders(order_id),
  account_ref uuid NOT NULL,
  sale_receipt_ref uuid NOT NULL UNIQUE,
  recorded_by name NOT NULL DEFAULT session_user,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON store_payment_ledger_refs FROM PUBLIC;

CREATE OR REPLACE FUNCTION store_request_refund(uuid, text, timestamptz, bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $refund$
DECLARE
  inserted integer;
BEGIN
  INSERT INTO public.store_refund_reviews (case_id, order_id, requested_by, requested_at, amount)
  SELECT $1, orders.order_id, session_user, $3, $4
  FROM public.store_orders AS orders
  JOIN public.pagaqr_confirmations AS confirmation USING (order_id)
  WHERE orders.order_id = $2 AND confirmation.confirmed_at <= $3 AND $4 > 0 AND $4 <= confirmation.amount
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted = 1;
END;
$refund$;
CREATE OR REPLACE FUNCTION store_approve_refund(uuid, timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $refund$
DECLARE
  review record;
  saved integer;
BEGIN
  SELECT order_id, amount INTO review FROM public.store_refund_reviews
  WHERE case_id = $1 AND approved_at IS NULL AND requested_at <= $2 AND requested_by <> session_user;
  IF NOT FOUND OR NOT public.store_compensation_fits(review.order_id, review.amount, 0) THEN
    RETURN false;
  END IF;
  UPDATE public.store_refund_reviews SET approved_by = session_user, approved_at = $2
  WHERE case_id = $1 AND approved_at IS NULL;
  GET DIAGNOSTICS saved = ROW_COUNT;
  RETURN saved = 1;
END;
$refund$;
CREATE OR REPLACE FUNCTION store_record_refund_result(uuid, timestamptz, text, uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $refund$
  WITH saved AS (
    UPDATE public.store_refund_reviews
    SET resolved_by = session_user, resolved_at = $2, outcome = $3, receipt_ref = $4
    WHERE case_id = $1 AND resolved_at IS NULL AND approved_at <= $2 AND approved_by = session_user
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM saved)
$refund$;
REVOKE ALL ON FUNCTION store_request_refund(uuid, text, timestamptz, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_approve_refund(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_record_refund_result(uuid, timestamptz, text, uuid) FROM PUBLIC`;

// One lock space per schema owner, so two instances never create the table at the same time.
const STORE_SCHEMA_LOCK = 4_718_301;

/** Creates the store's tables; run with the schema owner and serialize concurrent preparations. */
export async function migrateStore(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [STORE_SCHEMA_LOCK]);
    await client.query(
      [
        SCHEMA,
        CONSUMER_CLAIMS_SCHEMA,
        PAYMENT_SUMMARY_SCHEMA,
        CONTRACT_DEFAULTS_SCHEMA,
        CANCELLATION_TERMS_SCHEMA,
        PAID_ORDER_SCHEMA,
      ].join(";\n"),
    );
    await client.query("COMMIT");
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}

const CONSUMER_CLAIMS_SCHEMA = `CREATE TABLE IF NOT EXISTS store_consumer_claims (
  case_id uuid PRIMARY KEY,
  order_id text NOT NULL REFERENCES store_orders(order_id),
  kind text NOT NULL CHECK (kind IN ('short_quantity', 'product_mismatch', 'other_statutory_case')),
  requested text NOT NULL CHECK (requested IN ('replacement', 'refund')),
  offer jsonb NOT NULL,
  offer_lines jsonb NOT NULL,
  paid_centavos bigint NOT NULL CHECK (paid_centavos > 0),
  sale_receipt_ref uuid NOT NULL,
  evidence_ref uuid NOT NULL,
  basis_ref uuid,
  requested_by name NOT NULL,
  requested_at timestamptz NOT NULL,
  decision text CHECK (decision IN ('declined', 'replacement', 'refund')),
  decided_by name,
  decided_at timestamptz,
  bonus_centavos bigint CHECK (bonus_centavos >= 0),
  resolved_at timestamptz,
  resolution_ref uuid UNIQUE,
  UNIQUE (order_id, kind, evidence_ref),
  CHECK ((kind = 'other_statutory_case') = (basis_ref IS NOT NULL)),
  CHECK ((decision IS NULL) = (decided_at IS NULL) AND (decided_at IS NULL) = (decided_by IS NULL)
    AND (decision IS NULL) = (bonus_centavos IS NULL)),
  CHECK (decided_at IS NULL OR (decided_by <> requested_by AND decided_at >= requested_at)),
  CHECK (decision IS NULL OR (decision = 'declined' AND bonus_centavos = 0)
    OR (decision = requested AND bonus_centavos >= (paid_centavos + 4) / 5)),
  CHECK ((resolved_at IS NULL) = (resolution_ref IS NULL)),
  CHECK (resolved_at IS NULL OR (decided_at IS NOT NULL AND resolved_at >= decided_at))
);
REVOKE ALL ON store_consumer_claims FROM PUBLIC;

CREATE OR REPLACE FUNCTION store_open_consumer_claim(uuid, text, text, text, uuid, uuid, timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $claim$
DECLARE
  inserted integer;
BEGIN
    INSERT INTO public.store_consumer_claims
      (case_id, order_id, kind, requested, offer, offer_lines, paid_centavos, sale_receipt_ref,
       evidence_ref, basis_ref, requested_by, requested_at)
    SELECT $1, orders.order_id, $3, $4, orders.acceptance, orders.lines, payment.amount, ledger.sale_receipt_ref,
      $5, $6, session_user, $7
    FROM public.store_orders AS orders
    JOIN public.pagaqr_confirmations AS payment USING (order_id)
    JOIN public.pagaqr_attempts AS attempt ON attempt.attempt_id = payment.attempt_id
    JOIN public.store_payment_ledger_refs AS ledger ON ledger.order_id = orders.order_id
    WHERE orders.order_id = $2 AND payment.confirmed_at <= $7
      AND orders.version = attempt.order_version AND orders.acceptance->>'orderVersion' = orders.version::text
      AND orders.acceptance->>'totalCentavos' = payment.amount::text
      AND $3 IN ('short_quantity', 'product_mismatch', 'other_statutory_case')
      AND ($3 = 'other_statutory_case') = ($6 IS NOT NULL) AND $4 IN ('replacement', 'refund')
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted = 1;
END;
$claim$;
-- Per order, approved refunds stay within the amount charged, and refunds plus bonuses within
-- 120 % of it, rounded up like the 20 % minimum bonus. While every claim refund carries that
-- minimum, the second limit implies the first; the first keeps the rule if the minimum changes.
-- Locking the order makes concurrent approvals wait for each other; repeatable read would hide
-- the approval it waited for.
CREATE OR REPLACE FUNCTION store_compensation_fits(text, bigint, bigint) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $cap$
DECLARE
  paid bigint;
  refunded bigint;
  bonus bigint;
BEGIN
  IF current_setting('transaction_isolation') = 'repeatable read' THEN
    RAISE EXCEPTION 'compensation approvals need read committed or serializable isolation'
      USING ERRCODE = 'invalid_transaction_state';
  END IF;
  PERFORM 1 FROM public.store_orders WHERE order_id = $1 FOR UPDATE;
  SELECT amount INTO paid FROM public.pagaqr_confirmations WHERE order_id = $1;
  SELECT COALESCE(sum(amount), 0) INTO refunded FROM public.store_refund_reviews
  WHERE order_id = $1 AND approved_at IS NOT NULL AND outcome IS DISTINCT FROM 'declined';
  SELECT refunded + COALESCE(sum(paid_centavos) FILTER (WHERE decision = 'refund'), 0),
    COALESCE(sum(bonus_centavos), 0)
  INTO refunded, bonus FROM public.store_consumer_claims WHERE order_id = $1 AND decision IS NOT NULL;
  RETURN paid IS NOT NULL AND refunded + $2 <= paid
    AND refunded + $2 + bonus + $3 <= paid + (paid + 4) / 5;
END;
$cap$;
REVOKE ALL ON FUNCTION store_compensation_fits(text, bigint, bigint) FROM PUBLIC;
CREATE OR REPLACE FUNCTION store_decide_consumer_claim(uuid, timestamptz, text, bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $claim$
DECLARE
  claim record;
  saved integer;
BEGIN
  SELECT order_id, paid_centavos INTO claim FROM public.store_consumer_claims
  WHERE case_id = $1 AND decided_at IS NULL AND requested_by <> session_user AND requested_at <= $2
    AND (($3 = 'declined' AND $4 = 0) OR ($3 = requested AND $4 >= (paid_centavos + 4) / 5));
  IF NOT FOUND OR ($3 <> 'declined' AND NOT public.store_compensation_fits(
    claim.order_id, CASE WHEN $3 = 'refund' THEN claim.paid_centavos ELSE 0 END, $4)) THEN
    RETURN false;
  END IF;
  UPDATE public.store_consumer_claims SET decision = $3, decided_by = session_user,
    decided_at = $2, bonus_centavos = $4
  WHERE case_id = $1 AND decided_at IS NULL;
  GET DIAGNOSTICS saved = ROW_COUNT;
  RETURN saved = 1;
END;
$claim$;
CREATE OR REPLACE FUNCTION store_resolve_consumer_claim(uuid, timestamptz, uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $claim$
  WITH saved AS (
    UPDATE public.store_consumer_claims SET resolved_at = $2, resolution_ref = $3
    WHERE case_id = $1 AND resolved_at IS NULL AND decided_at <= $2 AND decided_by = session_user
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM saved)
$claim$;
REVOKE ALL ON FUNCTION store_open_consumer_claim(uuid, text, text, text, uuid, uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_decide_consumer_claim(uuid, timestamptz, text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION store_resolve_consumer_claim(uuid, timestamptz, uuid) FROM PUBLIC`;

const PAYMENT_SUMMARY_SCHEMA = `
ALTER TABLE store_privacy_consents DROP CONSTRAINT IF EXISTS store_privacy_consents_purpose_check;
ALTER TABLE store_privacy_consents ADD CONSTRAINT store_privacy_consents_purpose_check
  CHECK (purpose IN ('send_order_charge', 'optional_payment_summary'))`;

const CONTRACT_DEFAULTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS store_contract_defaults (
  case_id uuid PRIMARY KEY,
  order_id text NOT NULL REFERENCES store_orders(order_id),
  occurred_on date NOT NULL,
  purge_on date GENERATED ALWAYS AS ((occurred_on + INTERVAL '72 months')::date) STORED
);
CREATE INDEX IF NOT EXISTS store_contract_defaults_due ON store_contract_defaults (purge_on, case_id);
REVOKE ALL ON store_contract_defaults FROM PUBLIC`;

const CANCELLATION_TERMS_SCHEMA = `
CREATE TABLE IF NOT EXISTS store_privacy_cancellation_terms (
  case_id uuid PRIMARY KEY REFERENCES store_privacy_requests(case_id),
  basis_ref uuid NOT NULL,
  period_from date NOT NULL,
  period_value integer NOT NULL CHECK (period_value > 0),
  period_unit text NOT NULL CHECK (period_unit IN ('days', 'months')),
  blocked_until timestamptz NOT NULL
);
REVOKE ALL ON store_privacy_cancellation_terms FROM PUBLIC;
CREATE TABLE IF NOT EXISTS store_privacy_cancellation_reviews (
  case_id uuid NOT NULL REFERENCES store_privacy_requests(case_id),
  checked_at timestamptz NOT NULL,
  datasets jsonb NOT NULL CHECK (jsonb_typeof(datasets) = 'array'),
  PRIMARY KEY (case_id, checked_at)
);
REVOKE ALL ON store_privacy_cancellation_reviews FROM PUBLIC`;

// A confirmed order is the record of what the buyer paid for: the application may still mark it delivered, once,
// but never rewrite its lines, total, version, acceptance or cancellation. Tables are qualified so a temporary
// table of the same name cannot stand in for the confirmations.
const PAID_ORDER_SCHEMA = `
CREATE OR REPLACE FUNCTION store_order_stays_as_paid() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $paid$
BEGIN
  IF OLD.fulfilled_at IS NOT NULL AND NEW.fulfilled_at IS DISTINCT FROM OLD.fulfilled_at THEN
    RAISE EXCEPTION 'store_orders: a delivery is final' USING ERRCODE = 'check_violation';
  END IF;
  -- The store schema can exist before the SDK's; the nested IF plans the lookup only once the table is there.
  IF (NEW.version, NEW.lines, NEW.total_centavos, NEW.cancelled, NEW.acceptance)
       IS DISTINCT FROM (OLD.version, OLD.lines, OLD.total_centavos, OLD.cancelled, OLD.acceptance)
     AND to_regclass('public.pagaqr_confirmations') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.pagaqr_confirmations WHERE order_id = OLD.order_id) THEN
      RAISE EXCEPTION 'store_orders: a confirmed order cannot change' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$paid$;
CREATE OR REPLACE TRIGGER store_orders_stay_as_paid BEFORE UPDATE ON store_orders
  FOR EACH ROW EXECUTE FUNCTION store_order_stays_as_paid()`;

/** Grants only the storefront permissions used by the generated application. */
export async function grantStoreApplicationRole(pool: Pool, role: string): Promise<void> {
  const to = escapeIdentifier(role);
  await pool.query(`GRANT USAGE ON SCHEMA public TO ${to}`);
  await pool.query(
    `GRANT SELECT, INSERT ON store_orders, store_privacy_notices, store_privacy_consents, store_order_support TO ${to}`,
  );
  await pool.query(
    `GRANT UPDATE (version, lines, total_centavos, cancelled, fulfilled_at) ON store_orders TO ${to}`,
  );
}
