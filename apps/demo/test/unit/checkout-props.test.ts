import { describe, expect, test } from "vitest";
import { checkoutPropsFor } from "../../src/pagaqr/checkout-props";
import { openOrder } from "../support/order-repository-contract";

const ENV = { PAGAQR_MERCHANT_NAME: "  Café Origen S.A. de C.V.  " };

describe("the checkout props of the order page", () => {
  test("take the version and the total from the same read of the order", () => {
    const order = { ...openOrder(2), version: 4 };
    expect(checkoutPropsFor(order, ENV)).toEqual({
      orderId: order.id,
      orderVersion: 4,
      totalCentavos: order.totalCentavos,
      merchantName: "Café Origen S.A. de C.V.",
      phonePrivacyNotice: {
        summary:
          "El proyecto PagaQR es responsable de estos datos. " +
          "Esta tienda de demostración no tiene operación comercial. " +
          "Usamos el celular para enviarte este cobro por CoDi. Puedes pagar con QR sin proporcionarlo. " +
          "Para ejercer tus derechos, escribe a pagarqr@gmail.com. " +
          "Aviso actualizado: ahora te pedimos autorización al elegir celular.",
        href: "/privacidad",
        version: "2026-12-04.1",
        requireConsent: true,
      },
    });
  });

  test("are absent for a cancelled order or a store without a merchant name", () => {
    expect(checkoutPropsFor({ ...openOrder(), cancelled: true }, ENV)).toBeUndefined();
    expect(checkoutPropsFor(openOrder(), {})).toBeUndefined();
    expect(checkoutPropsFor(openOrder(), { PAGAQR_MERCHANT_NAME: "   " })).toBeUndefined();
  });
});
