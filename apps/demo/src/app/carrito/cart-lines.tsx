import { formatMXN } from "../../store/money";
import { MAX_QUANTITY } from "../cart-storage";

export interface CartProduct {
  readonly id: string;
  readonly name: string;
  readonly priceCentavos: number;
}

export interface CartRow {
  readonly productId: string;
  readonly quantity: number;
  readonly product: CartProduct;
}

interface Props {
  rows: readonly CartRow[];
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
}

/** The cart table; every control carries the product name for assistive technology. */
export function CartLines({ rows, onQuantity, onRemove }: Props) {
  return (
    <table>
      <thead>
        <tr>
          <th>Producto</th>
          <th className="num">Cantidad</th>
          <th className="num hide-sm">Precio</th>
          <th>
            <span className="visually-hidden">Acciones</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ productId, quantity, product }) => (
          <tr key={productId}>
            <td>{product.name}</td>
            <td className="num">
              <input
                type="number"
                min={1}
                max={MAX_QUANTITY}
                value={quantity}
                aria-label={`Cantidad de ${product.name}`}
                onChange={(event) => {
                  const value = Math.trunc(Number(event.target.value)) || 1;
                  onQuantity(productId, Math.max(1, Math.min(MAX_QUANTITY, value)));
                }}
              />
            </td>
            <td className="num hide-sm">{formatMXN(product.priceCentavos)}</td>
            <td>
              <button
                type="button"
                className="secondary"
                aria-label={`Quitar ${product.name}`}
                onClick={() => onRemove(productId)}
              >
                Quitar
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
