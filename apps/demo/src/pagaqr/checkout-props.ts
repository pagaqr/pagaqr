import "server-only";
import type { CheckoutPhonePrivacyNotice } from "@pagaqr/checkout-react";
import type { Order } from "../store/orders";
import {
  PRIVACY_CONTACT,
  PRIVACY_CONTEXT,
  PRIVACY_CONTROLLER,
  PRIVACY_NOTICE_VERSION,
} from "./privacy-notice";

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
  "En modo de prueba, tu banco mostrará al titular de la cuenta de pruebas de pey.";

const PHONE_NOTICE = Object.freeze({
  summary: [
    PRIVACY_CONTROLLER,
    PRIVACY_CONTEXT,
    "Usamos el celular para enviarte este cobro por CoDi. Puedes pagar con QR sin proporcionarlo.",
    "Para ejercer tus derechos, escribe a " + PRIVACY_CONTACT + ".",
    "Aviso actualizado: ahora te pedimos autorización al elegir celular.",
  ].join(" "),
  href: "/privacidad",
  version: PRIVACY_NOTICE_VERSION,
  requireConsent: true,
});

type Env = Readonly<Record<string, string | undefined>>;

/** The checkout props of an open order; undefined while the store has no merchant name to show. */
export function checkoutPropsFor(order: Order, env: Env = process.env): CheckoutProps | undefined {
  const merchantName = env["PAGAQR_MERCHANT_NAME"]?.trim();
  if (!merchantName || order.cancelled) return undefined;
  // Version and total come from the same read, so the checkout charges exactly what the buyer sees.
  return {
    orderId: order.id,
    orderVersion: order.version,
    totalCentavos: order.totalCentavos,
    merchantName,
    ...(env["PAGAQR_ENVIRONMENT"] === "test" ? { merchantNotice: TEST_MERCHANT_NOTICE } : {}),
    phonePrivacyNotice: PHONE_NOTICE,
  };
}
