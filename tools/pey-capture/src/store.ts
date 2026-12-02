import type { Pool, PoolClient } from "pg";
import type { CaptureOutcome, CaptureStore } from "./protocol.js";

export async function inTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (cause) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw cause;
  } finally {
    client.release(discard);
  }
}

export function postgresCaptureStore(pool: Pool): CaptureStore {
  return {
    save: (record) =>
      inTransaction(pool, async (client): Promise<CaptureOutcome> => {
        const { campaignId, webhookId, receivedAt, fingerprint, envelope } = record;
        const inserted = await client.query(
          `INSERT INTO capture_notices
           (campaign_id, webhook_id, fingerprint, envelope, first_received_at, last_received_at)
         VALUES ($1, $2, $3, $4, $5, $5) ON CONFLICT (campaign_id, webhook_id) DO NOTHING`,
          [campaignId, webhookId, fingerprint, envelope, receivedAt],
        );
        let outcome: CaptureOutcome = "stored";
        if (inserted.rowCount === 0) {
          const updated = await client.query(
            `UPDATE capture_notices
             SET delivery_count = delivery_count + 1,
                 first_received_at = LEAST(first_received_at, $4),
                 last_received_at = GREATEST(last_received_at, $4)
           WHERE campaign_id = $1 AND webhook_id = $2 AND fingerprint = $3`,
            [campaignId, webhookId, fingerprint, receivedAt],
          );
          outcome = updated.rowCount === 1 ? "duplicate" : "anomaly";
        }
        await client.query(
          "INSERT INTO capture_deliveries (campaign_id, webhook_id, received_at, outcome) VALUES ($1, $2, $3, $4)",
          [campaignId, webhookId, receivedAt, outcome],
        );
        return outcome;
      }),
  };
}
