import { expect, test } from "vitest";
import { closeCampaign, exportCapture, openCampaign } from "../../src/campaign.js";
import { redactCapture } from "../../src/offline.js";
import { createCaptureReceiver } from "../../src/receiver.js";
import { postgresCaptureStore } from "../../src/store.js";
import { FIXTURE_BODY, privateKeyBytes } from "../support/campaign-fixtures.js";
import { database, notice, options, signedHeaders, TEST_SECRET, WEBHOOK_ID } from "../support/fixtures.js";

test("runs a synthetic campaign through rotation, export, review and retirement", async () => {
  const db = await database();
  const id = "acceptance-campaign";
  const previous = "whsec_" + Buffer.alloc(32, 25).toString("base64");
  let now = Date.now();
  const clock = () => now;
  try {
    const end = new Date(now + 60_000);
    await openCampaign(db.pool, id, new Date(now - 1000), end);
    const base = await options(postgresCaptureStore(db.pool, clock));
    const deadline = now + 5000;
    const receive = createCaptureReceiver({
      ...base,
      campaignId: id,
      clock,
      webhookSecrets: [TEST_SECRET, previous],
      previousSecretExpiresAt: deadline,
    });
    expect(
      (await receive(notice(FIXTURE_BODY, signedHeaders(FIXTURE_BODY, WEBHOOK_ID, previous)))).status,
    ).toBe(204);
    const exported = await exportCapture(db.pool, id, WEBHOOK_ID, clock);
    expect(exported).toBeDefined();
    if (!exported) return;
    expect((await redactCapture(exported, await privateKeyBytes(), clock)).toString()).toContain("0.0100e+0");
    now = deadline;
    expect(
      (await receive(notice(FIXTURE_BODY, signedHeaders(FIXTURE_BODY, WEBHOOK_ID, previous)))).status,
    ).toBe(401);
    expect((await receive(notice(FIXTURE_BODY))).status).toBe(204);
    expect(await closeCampaign(db.pool, id, "approved", clock)).toBe("closed");
    expect(await exportCapture(db.pool, id, WEBHOOK_ID, clock)).toBeUndefined();
    expect((await receive(notice(FIXTURE_BODY))).status).toBe(410);
    expect(
      (await db.pool.query("SELECT 1 FROM capture_deliveries WHERE campaign_id=$1", [id])).rowCount,
    ).toBe(0);
  } finally {
    await db.dispose();
  }
});
