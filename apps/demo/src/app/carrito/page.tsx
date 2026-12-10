import { catalog } from "../../store/catalog";
import { storeTerms } from "../../store/store-terms";
import { Cart } from "./cart";

export default function CartPage() {
  const products = catalog.products.map(({ id, name, priceCentavos, image }) => ({
    id,
    name,
    priceCentavos,
    image,
  }));
  return (
    <main className="container">
      <div className="page-title">
        <h1>Tu carrito</h1>
      </div>
      <section className="section">
        <Cart products={products} terms={storeTerms()} />
      </section>
    </main>
  );
}
