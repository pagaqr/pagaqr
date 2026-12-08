import "server-only";
import type { CheckoutPhonePrivacyNotice } from "@pagaqr/checkout-react";
import type { Order } from "../store/orders";
import { getPrivacyNotice } from "./privacy-notice";

/** What the order page hands the buyer checkout: one read of the order, and the merchant's registered name. */
export interface CheckoutProps {
  readonly orderId: string;
  readonly orderVersion: number;
  readonly totalCentavos: number;
  readonly merchantName: string;
  readonly merchantNotice?: string;
  readonly phonePrivacyNotice: CheckoutPhonePrivacyNotice;
}

const TEST_MERCHANT_NOTICE =
  "Es un cobro real en el ambiente productivo de pey. Tu banco mostrará al titular de la cuenta de prueba de pey.";

type Env = Readonly<Record<string, string | undefined>>;

/** The checkout props of an open order; undefined while the store has no merchant name to show. */
export function checkoutPropsFor(order: Order, env: Env = process.env): CheckoutProps | undefined {
  const merchantName = env["PAGAQR_MERCHANT_NAME"]?.trim();
  const notice = getPrivacyNotice();
  if (!merchantName || order.cancelled || !notice) return undefined;
  // Version and total come from the same read, so the checkout charges exactly what the buyer sees.
  return {
    orderId: order.id,
    orderVersion: order.version,
    totalCentavos: order.totalCentavos,
    merchantName,
    ...(env["PAGAQR_ENVIRONMENT"] === "test" ? { merchantNotice: TEST_MERCHANT_NOTICE } : {}),
    phonePrivacyNotice: {
      href: "/privacidad",
      summary: notice.summary,
      version: notice.version,
      requireConsent: true,
    },
  };
}
