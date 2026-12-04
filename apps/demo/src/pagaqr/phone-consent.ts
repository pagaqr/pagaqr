import "server-only";
import type { FetchRoutesOptions } from "pagaqr/fetch";
import type { Pool } from "pg";
import { getPrivacyNotice } from "./privacy-notice";

/** The reference store keeps the current notice and the affirmative action separate. */
export function createPhoneConsent(pool: Pool): NonNullable<FetchRoutesOptions["authorizePhoneUse"]> {
  const currentVersion = getPrivacyNotice()?.version;
  return async ({ headers, orderId, orderVersion, sessionId, now }) => {
    const notice = headers.get("x-pagaqr-privacy-notice");
    if (!currentVersion || notice !== currentVersion) return false;
    const result = await pool.query<{ allowed: boolean }>(
      `WITH eligible AS (
         SELECT orders.order_id, orders.version
         FROM store_orders AS orders
         JOIN store_privacy_notices AS available ON available.order_id = orders.order_id
         WHERE orders.order_id = $1 AND orders.version = $2 AND orders.buyer_session_hash = $3
           AND available.notice_version = $4 AND available.available_at <= $6 AND NOT orders.cancelled
           AND orders.phone_use_ended_at IS NULL
         FOR UPDATE OF orders
       ), recorded AS (
         INSERT INTO store_privacy_consents (order_id, order_version, notice_version, purpose, consented_at)
         SELECT order_id, version, $4, $5, $6 FROM eligible
         ON CONFLICT DO NOTHING
       )
       SELECT EXISTS (SELECT 1 FROM eligible) AS allowed`,
      [orderId, orderVersion, sessionId, notice, "send_order_charge", now],
    );
    return result.rows[0]?.allowed === true;
  };
}
