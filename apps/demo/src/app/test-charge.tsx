"use client";

import { useState } from "react";
import { ORDER_TERMS_VERSION } from "../order-terms";
import { formatMXN } from "../store/money";
import { submitOrder } from "./carrito/submit-order";

interface TestProduct {
  readonly id: string;
  readonly priceCentavos: number;
}

/** Orders one unit of the test product through the same endpoint and checks as the cart. */
export function orderTestCharge(fetchFn: typeof fetch, product: TestProduct) {
  return submitOrder(fetchFn, [{ productId: product.id, quantity: 1 }], {
    totalCentavos: product.priceCentavos,
    termsVersion: ORDER_TERMS_VERSION,
  });
}

/** Takes the visitor straight to a one-cent order, ready to pay; whatever is in the cart stays there. */
export function TestCharge({ product }: { product: TestProduct }) {
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const price = formatMXN(product.priceCentavos);

  const order = async () => {
    setSending(true);
    setError("");
    const result = await orderTestCharge(fetch, product);
    setSending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    window.location.assign(`/pedido/${encodeURIComponent(result.orderId)}`);
  };

  return (
    <div className="test-charge">
      <button type="button" className="btn-solid" disabled={sending} onClick={() => void order()}>
        {sending ? "Creando pedido…" : `Paga ${price} real con CoDi`}
      </button>
      <p className="note">
        Al crear el pedido aceptas un total de {price} MXN. Esta tienda es una demostración y no envía
        productos.
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
