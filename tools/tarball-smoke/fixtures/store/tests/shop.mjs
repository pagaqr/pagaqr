import { createSafeLogger, centavos } from "pagaqr";
import { createNoticeHandler } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";

function money(value) {
  const result = centavos(value);
  if (!result.ok) throw new Error("Invalid synthetic order amount");
  return result.value;
}

export async function issueOrder(persistence, mock) {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const snapshot = {
    orderId: "ord_tarball_smoke_00000000",
    version: 1,
    total: money(15_000),
    cancelled: false,
  };
  const now = new Date();
  const reserved = await persistence.reserveCharge({
    snapshot,
    channel: "qr",
    now,
    expiresAt: new Date(now.getTime() + 600_000),
  });
  if (!reserved.reserved) throw new Error("Synthetic order was not reserved");
  const charge = await gateway.createQrCharge({
    amount: money(15_000),
    reference: "1",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("Synthetic charge was not issued");
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: charge.chargeId });
  const handler = createNoticeHandler({
    logger: createSafeLogger(() => undefined),
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway,
    persistence,
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === snapshot.orderId ? snapshot : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
  });
  return { handler, chargeId: charge.chargeId, orderId: snapshot.orderId };
}
