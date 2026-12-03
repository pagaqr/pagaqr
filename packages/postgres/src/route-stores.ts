// The Fetch routes' state, shared through the store's database: a serverless deployment or several
// instances see the same QR and the same phones per session, which memory per instance cannot do.
import { createHmac } from "node:crypto";
import type { ClockPort, OrderId } from "pagaqr";
import type { FetchQrMaterial, FetchQrStore, SessionPhoneCounter } from "pagaqr/fetch";
import type { Pool } from "pg";
import { checkout } from "./client.js";
import { ORDER_LOCK_SPACE } from "./persistence.js";

const systemClock: ClockPort = { now: () => new Date() };

/** The QR of each order, served by any instance until it expires. */
export function createPostgresQrStore(pool: Pool, clock: ClockPort = systemClock): FetchQrStore {
  return {
    async get(orderId: OrderId): Promise<FetchQrMaterial | undefined> {
      const result = await pool.query<{
        charge_id: string;
        payload: string;
        image: string | null;
        expires_at: Date;
      }>(
        "SELECT charge_id, payload, image, expires_at FROM pagaqr_qr_material WHERE order_id = $1 AND expires_at > $2",
        [orderId, clock.now()],
      );
      const row = result.rows[0];
      if (!row) return undefined;
      return {
        chargeId: row.charge_id,
        payload: row.payload,
        ...(row.image === null ? {} : { image: row.image }),
        expiresAtMs: row.expires_at.getTime(),
      };
    },
    async put(orderId: OrderId, material: FetchQrMaterial): Promise<void> {
      await pool.query("DELETE FROM pagaqr_qr_material WHERE expires_at <= $1", [clock.now()]);
      // Under the order's lock, the same one a reservation takes: a reservation that cancels this charge either ends
      // before the check below, which then sees it cancelled, or waits until this write is done.
      // A connection lost while checked out is caught on the client too; without that, it would end the process.
      const { client, done } = await checkout(pool);
      try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        await client.query("SELECT pg_advisory_xact_lock($1, hashtext($2))", [ORDER_LOCK_SPACE, orderId]);
        // A statement of its own, after the lock: its snapshot already holds whatever the lock waited for.
        const live = await client.query(
          `SELECT 1 FROM pagaqr_attempts
           WHERE charge_id = $1 AND order_id = $2 AND state = 'charge_issued' AND NOT cancelled`,
          [material.chargeId, orderId],
        );
        if (live.rowCount === 1) {
          await client.query(
            `INSERT INTO pagaqr_qr_material (order_id, charge_id, payload, image, expires_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (order_id) DO UPDATE SET charge_id = EXCLUDED.charge_id, payload = EXCLUDED.payload,
               image = EXCLUDED.image, expires_at = EXCLUDED.expires_at`,
            [
              orderId,
              material.chargeId,
              material.payload,
              material.image ?? null,
              new Date(material.expiresAtMs),
            ],
          );
        }
        await client.query("COMMIT");
        done();
      } catch (cause) {
        const rolledBack = await client.query("ROLLBACK").then(
          () => true,
          () => false,
        );
        done(!rolledBack);
        throw cause;
      }
    },
  };
}

const HOUR_MS = 60 * 60_000;
const DETECTION_THRESHOLD = 4;
// Serializes the observations of one session across instances; apart from the persistence's spaces.
const SESSION_LOCK_SPACE = 4_718_205;
const MIN_SECRET_LENGTH = 32;

/**
 * The phones seen in a session during the last hour, shared by every instance. It answers true
 * once, when the fourth distinct phone arrives. Every instance must use the same secret, which
 * keys the hashes that are stored instead of the session and the phone.
 */
export function createPostgresPhoneCounter(pool: Pool, secret: string): SessionPhoneCounter {
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new TypeError(
      `The phone counter secret must have at least ${String(MIN_SECRET_LENGTH)} characters`,
    );
  }
  const keyOf = (kind: string, value: string) =>
    createHmac("sha256", secret).update(kind).update("\0").update(value).digest("hex");
  return {
    async observe({ sessionId, phone, observedAtMs }) {
      const session = keyOf("session", sessionId);
      const number = keyOf("phone", phone);
      const at = new Date(observedAtMs);
      // Every session forgets what is older than the hour, also one that never comes back. Outside
      // the session's transaction, and skipping rows another observation holds, so it never waits
      // on another session nor makes one wait.
      await pool.query(
        `DELETE FROM pagaqr_session_phones WHERE ctid IN (
           SELECT ctid FROM pagaqr_session_phones WHERE observed_at <= $1 FOR UPDATE SKIP LOCKED)`,
        [new Date(observedAtMs - HOUR_MS)],
      );
      const { client, done } = await checkout(pool);
      try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        await client.query("SELECT pg_advisory_xact_lock($1, hashtext($2))", [SESSION_LOCK_SPACE, session]);
        const count = async () =>
          (
            await client.query<{ n: number }>(
              // Only the last hour: older rows another prune still holds are not this session's now.
              "SELECT count(*)::int AS n FROM pagaqr_session_phones WHERE session_key = $1 AND observed_at > $2",
              [session, new Date(observedAtMs - HOUR_MS)],
            )
          ).rows[0]?.n ?? 0;
        const before = await count();
        await client.query(
          `INSERT INTO pagaqr_session_phones (session_key, phone_key, observed_at) VALUES ($1, $2, $3)
           ON CONFLICT (session_key, phone_key)
           DO UPDATE SET observed_at = GREATEST(pagaqr_session_phones.observed_at, EXCLUDED.observed_at)`,
          [session, number, at],
        );
        const after = await count();
        await client.query("COMMIT");
        done();
        return before < DETECTION_THRESHOLD && after >= DETECTION_THRESHOLD;
      } catch (error) {
        const rolledBack = await client.query("ROLLBACK").then(
          () => true,
          () => false,
        );
        done(!rolledBack);
        throw error;
      }
    },
  };
}
