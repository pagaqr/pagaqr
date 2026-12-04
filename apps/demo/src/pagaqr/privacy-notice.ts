import "server-only";
import type { StorePrivacyNotice } from "./privacy-notice-model";

const CONTACT = "pagarqr@gmail.com";
const IDENTITY =
  "El proyecto PagaQR es responsable de estos datos. Esta tienda de demostración no tiene operación comercial.";
export const PRIVACY_NOTICE_VERSION = "2026-12-04.1";

const DEMO_NOTICE: StorePrivacyNotice = {
  heading: "Aviso de privacidad de la demo",
  identity: IDENTITY,
  summary: [
    IDENTITY,
    "Usamos el celular para enviarte este cobro por CoDi. Puedes pagar con QR sin proporcionarlo.",
    "Para ejercer tus derechos, escribe a " + CONTACT + ".",
    "Aviso actualizado: ahora te pedimos autorización al elegir celular.",
  ].join(" "),
  details:
    "El número se envía a pey al solicitar el cobro. Se conserva una huella para limitar los envíos y el rastro del pedido omite el celular.",
  contact: CONTACT,
  version: PRIVACY_NOTICE_VERSION,
  change: [
    "La versión anterior informaba el uso del celular para el cobro.",
    "La versión vigente pide una autorización separada para ese uso.",
  ],
};

export function getPrivacyNotice(): StorePrivacyNotice | undefined {
  return DEMO_NOTICE;
}
