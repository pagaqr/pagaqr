import { createHmac, randomBytes } from "node:crypto";
import { startPeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, createSafeLogger } from "pagaqr";
import type { OrderId, PersistencePort } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import type { IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, exportOrderEvidence, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";

test("contains a synthetic payment incident and verifies recovery before reopening", async () => {
  const source = await isolatedDatabase();
  let now = Date.now();
  const pey = await startPeyMock({ clock: () => now });
  const orderId = "fixture-recovery-paid" as OrderId;
  const otherId = "fixture-recovery-open" as OrderId;
  const original = pey.webhookSecret;
  const replacement = "whsec_" + randomBytes(32).toString("base64");
  const journal: string[] = [];
  const firstPhoneKey = randomBytes(32).toString("hex");
  const nextPhoneKey = randomBytes(32).toString("hex");
  const phone = "5500000134";
  let copy: IsolatedDatabase | undefined;
  try {
    await migrate(source.pool);
    const persist = createPostgresPersistence(source.pool);
    const mount = (
      persistence: PersistencePort,
      secret: string,
      chargesEnabled: boolean,
      phoneKeySecret = firstPhoneKey,
    ) =>
      createPagaqr({
        config: {
          environment: "test",
          gatewayBaseUrl: pey.baseUrl,
          bankAccountId: pey.bankAccountId,
          approvedClabe: MOCK_APPROVED_CLABE,
          webhookSecrets: [secret],
          pushExpirationSeconds: 600,
          qrExpirationSeconds: 600,
        },
        startup: fixtureStartup(pey),
        verifyNotice: createNoticeVerifier([secret]),
        gateway: createPeyGateway({
          baseUrl: pey.baseUrl,
          apiKey: pey.apiKey,
          bankAccountId: pey.bankAccountId,
        }),
        persistence,
        orders: {
          getOrderSnapshot: (id) =>
            Promise.resolve({
              orderId: id,
              cancelled: false,
              version: 1,
              total: centavosSinValidar(15000),
            }),
        },
        store: { bankAccountId: pey.bankAccountId, apiKeyId: pey.apiKeyId },
        clock: { now: () => new Date(now) },
        logger: createSafeLogger(() => undefined),
        phoneKeySecret,
        limits: { chargesEnabled },
      });
    const normal = await mount(persist, original, true);
    const first = await normal.startCharge({ orderId, channel: "qr" });
    if (first.kind !== "qr") throw new Error("Fixture did not issue a charge");
    const sendPush = (port: Awaited<ReturnType<typeof mount>>, name: string) =>
      port.startCharge({ orderId: name as OrderId, channel: "push", phone });
    for (let n = 0; n < 3; n++)
      expect(await sendPush(normal, "fixture-before-" + String(n))).toMatchObject({ kind: "push_sent" });
    expect(await sendPush(normal, "fixture-before-limited")).toMatchObject({ reason: "push_limit" });
    const { transactionId } = pey.pay(first.chargeId);
    const prepared = await pey.prepareWebhook(transactionId);
    const raw = { rawBody: new TextEncoder().encode(prepared.body), headers: prepared.headers };
    const databaseUnavailable = await mount(
      {
        ...persist,
        recordNoticeReceipt: () => Promise.reject(new Error("fixture storage unavailable")),
      },
      original,
      true,
    );
    expect(await databaseUnavailable.handlePaymentNotice(raw)).toEqual({ status: 503 });
    pey.script("GET", "/transaction/" + transactionId, [{ kind: "respond", status: 503 }]);
    expect(await normal.handlePaymentNotice(raw)).toMatchObject({
      status: 200,
      decision: { kind: "pending" },
    });
    expect(await normal.takeOrdersToFulfill(1)).toEqual([]);
    journal.push("triaged");

    const closed = await mount(persist, replacement, false, nextPhoneKey);
    expect(await closed.startCharge({ orderId: otherId, channel: "qr" })).toEqual({
      kind: "rejected",
      reason: "charges_disabled",
    });
    expect(await sendPush(closed, "fixture-during-rotation")).toMatchObject({ reason: "charges_disabled" });
    expect(pey.creations()).toHaveLength(4);
    journal.push("contained");
    expect(await closed.handlePaymentNotice(raw)).toEqual({ status: 401 });
    const at = new Date();
    const id = "fixture-recovery-rotation";
    const timestamp = String(Math.floor(at.getTime() / 1_000));
    const signature = createHmac("sha256", Buffer.from(replacement.slice(6), "base64"))
      .update(`${id}.${timestamp}.`)
      .update(raw.rawBody)
      .digest("base64");
    const active = {
      rawBody: raw.rawBody,
      headers: {
        "webhook-id": id,
        "webhook-timestamp": timestamp,
        "webhook-signature": "v1," + signature,
      },
    };
    expect(await closed.handlePaymentNotice(active)).toMatchObject({
      decision: { kind: "confirm", transactionId },
    });
    journal.push("retired_signing_key");
    expect(await closed.takeOrdersToFulfill(1)).toEqual([
      expect.objectContaining({ orderId, transactionId }),
    ]);
    await closed.acknowledgeFulfilled(orderId);
    const before = await exportOrderEvidence(source.pool, orderId, () => true);
    expect(before?.evidence.fulfillment?.acknowledgedAt).toBeInstanceOf(Date);

    const refused = await source.copyForRecovery(() => false);
    if (refused) await refused.dispose();
    expect(refused).toBeUndefined();
    expect(await closed.getOrderStatus(orderId)).toEqual({ state: "paid" });
    journal.push("approval_required");

    copy = await source.copyForRecovery(() => true);
    if (!copy) throw new Error("The authorized snapshot could not be restored");
    const recovered = await mount(createPostgresPersistence(copy.pool), replacement, false);
    now += 10 * 60_000 + 1;
    expect(await recovered.getOrderStatus(orderId)).toEqual({ state: "paid" });
    expect(await recovered.takeOrdersToFulfill(1)).toEqual([]);
    expect(await exportOrderEvidence(copy.pool, orderId, () => true)).toEqual(before);
    expect(await recovered.startCharge({ orderId: otherId, channel: "qr" })).toMatchObject({
      reason: "charges_disabled",
    });
    journal.push("restored_and_verified");

    const reopened = await mount(createPostgresPersistence(copy.pool), replacement, true, nextPhoneKey);
    expect(await reopened.startCharge({ orderId, channel: "qr" })).toMatchObject({
      reason: "order_already_paid",
    });
    expect(await reopened.startCharge({ orderId: otherId, channel: "qr" })).toMatchObject({ kind: "qr" });
    for (let n = 0; n < 3; n++)
      expect(await sendPush(reopened, "fixture-after-" + String(n))).toMatchObject({ kind: "push_sent" });
    expect(await sendPush(reopened, "fixture-after-limited")).toMatchObject({ reason: "push_limit" });
    expect(pey.creations()).toHaveLength(8);
    journal.push("reopened");
    expect(journal).toEqual([
      "triaged",
      "contained",
      "retired_signing_key",
      "approval_required",
      "restored_and_verified",
      "reopened",
    ]);
  } finally {
    try {
      await copy?.dispose();
    } finally {
      await pey.close();
      await source.dispose();
    }
  }
});
