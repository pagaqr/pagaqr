import type { Pool } from "pg";
import { activeWindow, closeCampaign, retireLocked } from "./campaign.js";
import { campaignTime, inTransaction } from "./database.js";
import type { CaptureOutcome, CaptureStore } from "./protocol.js";

type Saved = { outcome: "closed" } | { outcome: Exclude<CaptureOutcome, "closed">; expiresAt: number };

export function postgresCaptureStore(pool: Pool, clock?: () => number): CaptureStore {
  return {
    campaignExpiry: (campaignId) =>
      inTransaction(pool, async (client) => (await activeWindow(client, campaignId, clock))?.expires_at),
    async save(record) {
      const result = await inTransaction<Saved>(pool, async (client) => {
        const { campaignId, webhookId, receivedAt, fingerprint, envelope } = record;
        const window = await activeWindow(client, campaignId, clock);
        if (!window) return { outcome: "closed" };
        const inserted = await client.query(
          `INSERT INTO capture_notices
           (campaign_id, webhook_id, fingerprint, envelope, first_received_at, last_received_at)
         VALUES ($1, $2, $3, $4, $5, $5) ON CONFLICT (campaign_id, webhook_id) DO NOTHING`,
          [campaignId, webhookId, fingerprint, envelope, receivedAt],
        );
        let outcome: Exclude<CaptureOutcome, "closed"> = "stored";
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
        const expiresAt = window.expires_at.getTime();
        const now = await campaignTime(client, clock);
        if (now >= expiresAt) {
          await retireLocked(client, campaignId, now);
          return { outcome: "closed" };
        }
        return { outcome, expiresAt };
      });
      if (result.outcome !== "closed" && (await campaignTime(pool, clock)) >= result.expiresAt) {
        await closeCampaign(pool, record.campaignId, "expired", clock);
        return "closed";
      }
      return result.outcome;
    },
  };
}
