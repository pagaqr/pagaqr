import type { Pool, PoolClient } from "pg";
import { campaignTime, inTransaction } from "./database.js";
import { CAPTURE_ID } from "./protocol.js";

export interface EncryptedCapture {
  v: 1;
  campaignId: string;
  webhookId: string;
  expiresAt: string;
  envelope: string;
}

interface Window {
  opens_at: Date;
  expires_at: Date;
  closed_at: Date | null;
}

export async function openCampaign(pool: Pool, id: string, start: Date, end: Date): Promise<void> {
  if (!CAPTURE_ID.test(id) || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()))
    throw new Error("Invalid capture campaign");
  await pool.query("INSERT INTO capture_campaigns (campaign_id, opens_at, expires_at) VALUES ($1, $2, $3)", [
    id,
    start,
    end,
  ]);
}

async function lockedWindow(client: PoolClient, id: string): Promise<Window | undefined> {
  const { rows } = await client.query<Window>(
    "SELECT opens_at, expires_at, closed_at FROM capture_campaigns WHERE campaign_id=$1 FOR UPDATE",
    [id],
  );
  return rows[0];
}

export async function retireLocked(client: PoolClient, id: string, now: number): Promise<void> {
  await client.query(
    "UPDATE capture_campaigns SET closed_at = COALESCE(closed_at, $2) WHERE campaign_id=$1",
    [id, new Date(now)],
  );
  await client.query("DELETE FROM capture_notices WHERE campaign_id=$1", [id]);
}

export async function activeWindow(
  client: PoolClient,
  id: string,
  clock?: () => number,
): Promise<Window | undefined> {
  const window = await lockedWindow(client, id);
  if (!window || window.closed_at) return undefined;
  const now = await campaignTime(client, clock);
  if (now >= window.expires_at.getTime()) {
    await retireLocked(client, id, now);
    return undefined;
  }
  return now >= window.opens_at.getTime() ? window : undefined;
}

export async function exportCapture(
  pool: Pool,
  id: string,
  webhookId: string,
  clock?: () => number,
): Promise<EncryptedCapture | undefined> {
  const capture = await inTransaction<EncryptedCapture | undefined>(pool, async (client) => {
    const window = await activeWindow(client, id, clock);
    if (!window) return undefined;
    const { rows } = await client.query<{ envelope: Buffer }>(
      "SELECT envelope FROM capture_notices WHERE campaign_id=$1 AND webhook_id=$2",
      [id, webhookId],
    );
    const now = await campaignTime(client, clock);
    if (now >= window.expires_at.getTime()) {
      await retireLocked(client, id, now);
      return undefined;
    }
    const row = rows[0];
    return row
      ? {
          v: 1,
          campaignId: id,
          webhookId,
          expiresAt: window.expires_at.toISOString(),
          envelope: row.envelope.toString("base64"),
        }
      : undefined;
  });
  if (capture && (await campaignTime(pool, clock)) >= Date.parse(capture.expiresAt)) {
    await closeCampaign(pool, id, "expired", clock);
    return undefined;
  }
  return capture;
}

export function closeCampaign(
  pool: Pool,
  id: string,
  reason: "approved" | "expired",
  clock?: () => number,
): Promise<"closed" | "current" | "missing"> {
  return inTransaction(pool, async (client) => {
    const window = await lockedWindow(client, id);
    if (!window) return "missing";
    const now = await campaignTime(client, clock);
    if (!window.closed_at && reason === "expired" && now < window.expires_at.getTime()) return "current";
    await retireLocked(client, id, now);
    return "closed";
  });
}
