import { formatMXN } from "../../store/money";
import { MAX_QUANTITY } from "../cart-storage";

export interface CartProduct {
  readonly id: string;
  readonly name: string;
  readonly priceCentavos: number;
  readonly image?: string;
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

const clamp = (value: number) => Math.max(1, Math.min(MAX_QUANTITY, value));

/** The cart lines; every control carries the product name for assistive technology. */
export function CartLines({ rows, onQuantity, onRemove }: Props) {
  return (
    <ul className="cart-lines">
      {rows.map(({ productId, quantity, product }) => (
        <li key={productId} className="cart-line">
          <div className="cart-thumb">
            {product.image ? <img src={product.image} alt="" width={96} height={96} /> : null}
          </div>
          <div className="cart-name">
            <a href={`/producto/${productId}`}>{product.name}</a>
            <span>{formatMXN(product.priceCentavos)} c/u</span>
          </div>
          <div className="stepper">
            <button
              type="button"
              aria-label={`Uno menos de ${product.name}`}
              disabled={quantity <= 1}
              onClick={() => onQuantity(productId, clamp(quantity - 1))}
            >
              −
            </button>
            <input
              type="number"
              min={1}
              max={MAX_QUANTITY}
              value={quantity}
              aria-label={`Cantidad de ${product.name}`}
              onChange={(event) => onQuantity(productId, clamp(Math.trunc(Number(event.target.value)) || 1))}
            />
            <button
              type="button"
              aria-label={`Uno más de ${product.name}`}
              disabled={quantity >= MAX_QUANTITY}
              onClick={() => onQuantity(productId, clamp(quantity + 1))}
            >
              +
            </button>
          </div>
          <div className="cart-sub">{formatMXN(product.priceCentavos * quantity)}</div>
          <button
            type="button"
            className="cart-remove"
            aria-label={`Quitar ${product.name}`}
            onClick={() => onRemove(productId)}
          >
            Quitar
          </button>
        </li>
      ))}
    </ul>
  );
}
