import { catalog } from "../../store/catalog";
import { Cart } from "./cart";

export default function CartPage() {
  const products = catalog.products.map(({ id, name, priceCentavos }) => ({ id, name, priceCentavos }));
  return (
    <main className="container">
      <div className="page-title">
        <h1>Tu carrito</h1>
      </div>
      <section className="section panel">
        <Cart products={products} />
      </section>
    </main>
  );
}
