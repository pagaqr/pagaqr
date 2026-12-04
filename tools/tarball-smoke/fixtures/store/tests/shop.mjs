import { centavos, createSafeLogger, systemClock } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import { createFetchRoutes, createNoticeRoute, createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway, PEY_PROFILE } from "pagaqr/pey";

export const STORE_ORIGIN = "http://shop.test";
const APPROVED_CLABE = "000000000000000000";

function money(value) {
  const result = centavos(value);
  if (!result.ok) throw new Error("Invalid synthetic order amount");
  return result.value;
}

export async function mountShop(persistence, mock, query, approvedClabe = APPROVED_CLABE) {
  const { baseUrl, apiKey, apiKeyId, bankAccountId, webhookSecret } = mock;
  const snapshot = {
    orderId: "ord_tarball_smoke_00000000",
    version: 1,
    total: money(15_001),
    cancelled: false,
  };
  const logger = createSafeLogger(() => undefined);
  const gateway = createPeyGateway({ baseUrl, apiKey, bankAccountId });
  const pagaqr = await createPagaqr({
    config: {
      environment: "test",
      gatewayBaseUrl: baseUrl,
      bankAccountId,
      approvedClabe,
      webhookSecrets: [webhookSecret],
      pushExpirationSeconds: 600,
      qrExpirationSeconds: 600,
    },
    startup: {
      apiKey,
      profile: {
        ...PEY_PROFILE,
        officialBaseUrl: "https://api.pey.mx",
        testClabes: [APPROVED_CLABE],
        testWebhookSecrets: [webhookSecret],
      },
    },
    logger,
    verifyNotice: createNoticeVerifier([webhookSecret]),
    gateway,
    persistence,
    orders: {
      async getOrderSnapshot(id) {
        if (id !== snapshot.orderId) return undefined;
        const { rows } = await query("SELECT $1::text AS order_id", [id]);
        return rows[0]?.order_id === id ? snapshot : undefined;
      },
    },
    store: { bankAccountId, apiKeyId },
    clock: systemClock,
    phoneKeySecret: "synthetic-shop-phone-key-fixture-v1",
  });
  const { charge } = createFetchRoutes(pagaqr, {
    logger,
    storeOrigin: STORE_ORIGIN,
    authorizeOrderAccess: (_request, orderId) =>
      orderId === snapshot.orderId ? { sessionId: "synthetic" } : false,
  });
  return {
    orderId: snapshot.orderId,
    checkout: charge,
    notice: createNoticeRoute(pagaqr),
  };
}
