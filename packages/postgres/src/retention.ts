import type { Pool } from "pg";

export interface PhoneRetention {
  /** Keep all hashes that any active push window can still consult. */
  readonly windowMs: number;
  readonly now: Date;
  readonly limit?: number;
}

/** Runs with the owner. Erases only expired phone and session hashes, never a payment row. */
export async function purgeExpiredPhoneData(pool: Pool, options: PhoneRetention) {
  const { windowMs, now, limit = 500 } = options;
  const cutoff = new Date(now.getTime() - windowMs);
  if (
    !Number.isFinite(cutoff.getTime()) ||
    !Number.isSafeInteger(windowMs) ||
    windowMs <= 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 10_000
  ) {
    throw new RangeError("Invalid phone retention window or batch size");
  }
  const { rows } = await pool.query<{ attempts: number; sessions: number; qrMaterials: number }>(
    `WITH retired_attempts AS (
       SELECT attempt_id
       FROM pagaqr_attempts
       WHERE phone_key IS NOT NULL
         AND created_at <= $1::timestamptz
       ORDER BY created_at, attempt_id
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     ), retired_sessions AS (
       SELECT session_key, phone_key
       FROM pagaqr_session_phones
       WHERE observed_at <= $3::timestamptz - interval '1 hour'
       ORDER BY observed_at, session_key, phone_key
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     ), retired_qrs AS (
       SELECT order_id
       FROM pagaqr_qr_material
       WHERE expires_at <= $3
       ORDER BY expires_at, order_id
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     ), cleared AS (
       UPDATE pagaqr_attempts AS a SET phone_key = NULL
       FROM retired_attempts AS r
       WHERE a.attempt_id = r.attempt_id
       RETURNING 1
     ), removed AS (
       DELETE FROM pagaqr_session_phones AS s
       USING retired_sessions AS r
       WHERE s.session_key = r.session_key AND s.phone_key = r.phone_key
       RETURNING 1
     )
     , removed_qrs AS (
       DELETE FROM pagaqr_qr_material AS existing
       USING retired_qrs AS retired
       WHERE existing.order_id = retired.order_id
       RETURNING 1
     )
     SELECT (SELECT count(*)::int FROM cleared) AS attempts,
            (SELECT count(*)::int FROM removed) AS sessions,
            (SELECT count(*)::int FROM removed_qrs) AS "qrMaterials"`,
    [cutoff, limit, now],
  );
  const counts = rows[0];
  if (!counts) throw new Error("Missing phone retention result");
  return counts;
}
