import { expect, test, vi } from "vitest";
import { closeCampaign, exportCapture, openCampaign } from "../../src/campaign.js";
import { createCaptureReceiver } from "../../src/receiver.js";
import { createPurgeHandler, PURGE_PATH } from "../../src/purge.js";
import { postgresCaptureStore } from "../../src/store.js";
import {
  database,
  notice,
  options,
  RAW,
  signedHeaders,
  TEST_SECRET,
  WEBHOOK_ID,
} from "../support/fixtures.js";

test("rejects the previous secret at the cutover deadline", async () => {
  const previous = "whsec_" + Buffer.alloc(32, 19).toString("base64");
  const unrelated = "whsec_" + Buffer.alloc(32, 3).toString("base64");
  let now = Date.now();
  const deadline = now + 1000;
  const baseline = await options({ save: () => Promise.resolve("stored") });
  const receive = createCaptureReceiver({
    ...baseline,
    clock: () => now,
    webhookSecrets: [TEST_SECRET, previous],
    previousSecretExpiresAt: deadline,
  });
  const send = (secret: string) => receive(notice(RAW, signedHeaders(RAW, WEBHOOK_ID, secret)));
  expect((await send(TEST_SECRET)).status).toBe(204);
  expect((await send(previous)).status).toBe(204);
  expect((await send(unrelated)).status).toBe(401);
  now = deadline;
  expect((await send(previous)).status).toBe(401);
  expect((await send(TEST_SECRET)).status).toBe(204);
  const activeOnly = createCaptureReceiver(baseline);
  expect((await activeOnly(notice(RAW, signedHeaders(RAW, WEBHOOK_ID, previous)))).status).toBe(401);
});

test("closes and purges the expired campaign without touching another campaign", async () => {
  const db = await database();
  const short = "short-campaign";
  const other = "other-campaign";
  let now = Date.now();
  const clock = () => now;
  const expiry = now + 60_000;
  try {
    await openCampaign(db.pool, short, new Date(now - 1000), new Date(expiry));
    await openCampaign(db.pool, other, new Date(now - 1000), new Date(expiry + 60_000));
    const base = await options(postgresCaptureStore(db.pool, clock));
    const receive = createCaptureReceiver({ ...base, campaignId: short, clock });
    const receiveOther = createCaptureReceiver({ ...base, campaignId: other, clock });
    expect((await receive(notice())).status).toBe(204);
    expect((await receiveOther(notice())).status).toBe(204);
    expect(await closeCampaign(db.pool, short, "expired", clock)).toBe("current");
    expect(await exportCapture(db.pool, short, WEBHOOK_ID, clock)).toBeDefined();
    now = expiry;
    expect(await closeCampaign(db.pool, short, "expired", clock)).toBe("closed");
    expect(await exportCapture(db.pool, short, WEBHOOK_ID, clock)).toBeUndefined();
    expect((await receive(notice())).status).toBe(410);
    const { rows } = await db.pool.query<{ campaign_id: string }>("SELECT campaign_id FROM capture_notices");
    expect(rows.map(({ campaign_id }) => campaign_id)).toEqual([other]);
    expect(
      (await db.pool.query("SELECT 1 FROM capture_deliveries WHERE campaign_id=$1", [short])).rowCount,
    ).toBe(0);
    expect(await exportCapture(db.pool, other, WEBHOOK_ID, clock)).toBeDefined();
  } finally {
    await db.dispose();
  }
});

test("purges on a scheduled authenticated request at the exact deadline", async () => {
  const db = await database();
  const id = "scheduled-campaign";
  let now = Date.now();
  const clock = () => now;
  const expires = now + 60_000;
  const secret = "cron-secret-".repeat(4);
  const purge = createPurgeHandler({ pool: db.pool, campaignId: id, secret, clock });
  const request = (auth?: string) =>
    new Request("http://localhost" + PURGE_PATH, {
      ...(auth ? { headers: { authorization: "Bearer " + auth } } : {}),
    });
  try {
    await openCampaign(db.pool, id, new Date(now), new Date(expires));
    const receive = createCaptureReceiver({
      ...(await options(postgresCaptureStore(db.pool, clock))),
      campaignId: id,
      clock,
    });
    expect((await receive(notice())).status).toBe(204);
    expect((await purge(request(secret))).status).toBe(204);
    expect(await exportCapture(db.pool, id, WEBHOOK_ID, clock)).toBeDefined();
    now = expires;
    expect((await purge(request())).status).toBe(401);
    expect((await db.pool.query("SELECT 1 FROM capture_notices WHERE campaign_id=$1", [id])).rowCount).toBe(
      1,
    );
    expect((await purge(request(secret))).status).toBe(204);
    expect((await purge(request(secret))).status).toBe(204);
    expect((await db.pool.query("SELECT 1 FROM capture_notices WHERE campaign_id=$1", [id])).rowCount).toBe(
      0,
    );
    expect(await exportCapture(db.pool, id, WEBHOOK_ID, clock)).toBeUndefined();
  } finally {
    await db.dispose();
  }
});

test("rechecks the window after waiting for the campaign lock and caps it at 24 hours", async () => {
  const db = await database();
  const id = "locked-campaign";
  let now = Date.now();
  const clock = () => now;
  const deadline = now + 86_400_000;
  const observer = await db.pool.connect();
  let delivery: Promise<Response> | undefined;
  try {
    await expect(openCampaign(db.pool, "too-long", new Date(now), new Date(deadline + 1))).rejects.toThrow();
    await openCampaign(db.pool, id, new Date(now), new Date(deadline));
    await observer.query("BEGIN");
    await observer.query("SELECT 1 FROM capture_campaigns WHERE campaign_id=$1 FOR UPDATE", [id]);
    const receive = createCaptureReceiver({
      ...(await options(postgresCaptureStore(db.pool, clock))),
      campaignId: id,
      clock,
    });
    delivery = receive(notice());
    await vi.waitFor(
      async () => {
        const { rowCount } = await db.pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%capture_campaigns%'",
        );
        expect(rowCount).toBe(1);
      },
      { timeout: 5000 },
    );
    now = deadline;
    await observer.query("COMMIT");
    expect((await delivery).status).toBe(410);
    expect(await exportCapture(db.pool, id, WEBHOOK_ID, clock)).toBeUndefined();
  } finally {
    await observer.query("ROLLBACK");
    await delivery;
    observer.release();
    await db.dispose();
  }
});

test("checks the cutoff again after the capture commit", async () => {
  const db = await database();
  const observer = await db.pool.connect();
  const id = "commit-cutover";
  const gate = 495725;
  let now = Date.now();
  const clock = () => now;
  const deadline = now + 60_000;
  let delivery: Promise<Response> | undefined;
  try {
    await openCampaign(db.pool, id, new Date(now), new Date(deadline));
    await observer.query(`
      CREATE FUNCTION pause_campaign_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock(${gate}); RETURN NEW; END $$;
      CREATE CONSTRAINT TRIGGER pause_campaign
        AFTER INSERT ON capture_notices DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION pause_campaign_commit();
      SELECT pg_advisory_lock(${gate});
    `);
    const receive = createCaptureReceiver({
      ...(await options(postgresCaptureStore(db.pool, clock))),
      campaignId: id,
      clock,
    });
    delivery = receive(notice());
    await vi.waitFor(
      async () => {
        const { rows } = await db.pool.query(
          "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND objid=$1 AND NOT granted",
          [gate],
        );
        expect(rows).toHaveLength(1);
      },
      { timeout: 5000 },
    );
    now = deadline;
    await observer.query("SELECT pg_advisory_unlock($1)", [gate]);
    expect((await delivery).status).toBe(410);
    expect((await db.pool.query("SELECT 1 FROM capture_notices WHERE campaign_id=$1", [id])).rowCount).toBe(
      0,
    );
  } finally {
    await observer.query("SELECT pg_advisory_unlock($1)", [gate]);
    await delivery;
    observer.release();
    await db.dispose();
  }
});

test("does not return an export whose transaction reaches the cutoff", async () => {
  const db = await database();
  const id = "export-cutover";
  const now = Date.now();
  const deadline = now + 60_000;
  try {
    await openCampaign(db.pool, id, new Date(now), new Date(deadline));
    const receive = createCaptureReceiver({
      ...(await options(postgresCaptureStore(db.pool, () => now))),
      campaignId: id,
      clock: () => now,
    });
    expect((await receive(notice())).status).toBe(204);
    let reads = 0;
    expect(
      await exportCapture(db.pool, id, WEBHOOK_ID, () => (++reads <= 2 ? now : deadline)),
    ).toBeUndefined();
    expect((await db.pool.query("SELECT 1 FROM capture_notices WHERE campaign_id=$1", [id])).rowCount).toBe(
      0,
    );
  } finally {
    await db.dispose();
  }
});
test("rejects a rotation window longer than five minutes", async () => {
  const now = Date.now();
  const previous = "whsec_" + Buffer.alloc(32, 38).toString("base64");
  const base = await options({ save: () => Promise.resolve("stored") });
  const shared = { ...base, clock: () => now, webhookSecrets: [TEST_SECRET, previous] };
  const accepted = createCaptureReceiver({ ...shared, previousSecretExpiresAt: now + 300_000 });
  const invalid = createCaptureReceiver({ ...shared, previousSecretExpiresAt: now + 300_001 });
  expect((await accepted(notice())).status).toBe(204);
  expect((await invalid(notice())).status).toBe(503);
});
