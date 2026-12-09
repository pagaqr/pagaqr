-- The application role may update an attempt and a fulfillment, but only forward: a paid attempt never returns
-- to waiting, a cancellation or a charge id is never undone, and an acknowledged delivery is never reopened.
-- The grants already keep the application off the amounts; these triggers keep it off the past.

CREATE FUNCTION pagaqr_attempt_moves_forward() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state IS DISTINCT FROM OLD.state AND NOT (
    (OLD.state = 'pending' AND NEW.state IN ('charge_issued', 'charge_uncertain', 'paid', 'expired', 'cancelled'))
    OR (OLD.state = 'charge_uncertain' AND NEW.state IN ('charge_issued', 'paid', 'expired', 'cancelled'))
    OR (OLD.state = 'charge_issued' AND NEW.state IN ('paid', 'expired', 'cancelled'))
    OR (OLD.state = 'paid' AND NEW.state = 'fulfillment_queued')
  ) THEN
    RAISE EXCEPTION 'pagaqr_attempts: % cannot move to %', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.cancelled AND NOT NEW.cancelled THEN
    RAISE EXCEPTION 'pagaqr_attempts: a cancellation is final' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.charge_id IS NOT NULL AND NEW.charge_id IS DISTINCT FROM OLD.charge_id THEN
    RAISE EXCEPTION 'pagaqr_attempts: a charge id is final' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pagaqr_attempts_move_forward BEFORE UPDATE ON pagaqr_attempts
  FOR EACH ROW EXECUTE FUNCTION pagaqr_attempt_moves_forward();

CREATE FUNCTION pagaqr_fulfillment_moves_forward() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.acknowledged_at IS NOT NULL AND NEW.acknowledged_at IS DISTINCT FROM OLD.acknowledged_at THEN
    RAISE EXCEPTION 'pagaqr_fulfillments: an acknowledgement is final' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.taken_at IS NOT NULL AND NEW.taken_at IS DISTINCT FROM OLD.taken_at THEN
    RAISE EXCEPTION 'pagaqr_fulfillments: the first take is final' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pagaqr_fulfillments_move_forward BEFORE UPDATE ON pagaqr_fulfillments
  FOR EACH ROW EXECUTE FUNCTION pagaqr_fulfillment_moves_forward();
