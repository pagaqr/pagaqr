"use client";

import { useEffect, useState } from "react";
import { readCart, writeCart, type CartLine } from "../cart-storage";
import { CartLines, type CartProduct } from "./cart-lines";
import { submitOrder } from "./submit-order";
import type { StoreTerms } from "../../order-terms";
import { formatMXN } from "../../store/money";

export type { CartProduct } from "./cart-lines";

interface Props {
  readonly products: readonly CartProduct[];
  /** The terms the buyer accepts; without them the store takes no orders. */
  readonly terms: StoreTerms | undefined;
}

export function Cart({ products, terms }: Props) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => setLines(readCart()), []);

  const rows = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product ? [{ ...line, product }] : [];
  });
  const update = (next: CartLine[]) => {
    setLines(next);
    writeCart(next);
  };

  if (rows.length === 0)
    return (
      <div className="empty">
        <p>Tu carrito está vacío.</p>
        <a className="btn" href="/#cafe">
          Ver productos
        </a>
      </div>
    );

  const submit = async () => {
    if (!terms) return;
    setSending(true);
    setError("");
    const result = await submitOrder(fetch, rows, {
      totalCentavos: estimate,
      termsVersion: terms.version,
    });
    setSending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    update([]);
    window.location.assign(`/pedido/${encodeURIComponent(result.orderId)}`);
  };

  const pieces = rows.reduce((sum, row) => sum + row.quantity, 0);
  const estimate = rows.reduce((sum, row) => sum + row.product.priceCentavos * row.quantity, 0);

  return (
    <div className="cart-layout">
      <CartLines
        rows={rows}
        onQuantity={(productId, quantity) =>
          update(lines.map((l) => (l.productId === productId ? { productId, quantity } : l)))
        }
        onRemove={(productId) => update(lines.filter((l) => l.productId !== productId))}
      />
      <aside className="cart-summary" aria-labelledby="resumen">
        <h2 id="resumen">Resumen</h2>
        <dl className="leaders">
          <div>
            <dt>Piezas</dt>
            <dd>{pieces}</dd>
          </div>
        </dl>
        <div className="cart-total">
          <span>Total estimado</span>
          <strong>{formatMXN(estimate)}</strong>
        </div>
        <p className="note">
          {terms
            ? `Al crear el pedido aceptas el total mostrado. ${terms.delivery}`
            : "Esta tienda todavía no publica sus condiciones de entrega. Por ahora no recibe pedidos."}
        </p>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="btn-solid cart-submit"
          disabled={sending || !terms}
          onClick={() => void submit()}
        >
          {sending ? "Creando pedido…" : "Crear pedido"}
        </button>
        <p className="cart-pay">Pagas en el siguiente paso con CoDi, desde la app de tu banco.</p>
      </aside>
    </div>
  );
}
