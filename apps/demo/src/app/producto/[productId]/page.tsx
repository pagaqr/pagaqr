import Link from "next/link";
import { notFound } from "next/navigation";
import { catalog } from "../../../store/catalog";
import { formatMXN } from "../../../store/money";
import { AddToCart } from "../../add-to-cart";
import { productDetails } from "../../product-details";

export function generateStaticParams() {
  return catalog.products.map((product) => ({ productId: product.id }));
}

export default async function ProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const product = catalog.find((await params).productId);
  const details = product && productDetails[product.id];
  if (!product || !details) notFound();
  const [first, ...rest] = product.name.split(" · ");
  return (
    <main className="container product">
      <h1>
        {first}
        {rest.length > 0 ? <span className="light"> {rest.join(" ")}</span> : null}
      </h1>
      <div className="product-grid">
        <div className="product-main">
          <img src={product.image} alt={product.name} width={320} height={320} />
        </div>
        <figure className="product-thumb">
          <img src={product.image} alt="" width={320} height={320} />
          <figcaption>
            <span>[01]</span> {details.origin}
          </figcaption>
        </figure>
        <figure className="product-thumb dark">
          <img src={product.image} alt="" width={320} height={320} />
          <figcaption>
            <span>[02]</span> {formatMXN(product.priceCentavos)}
          </figcaption>
        </figure>
        <section className="product-info" aria-labelledby="descripcion">
          <div>
            <h2 id="descripcion">Descripción</h2>
            <p>{details.notes}</p>
            <p className="note">{product.description}</p>
          </div>
          <div>
            <h2>Características</h2>
            <dl className="leaders">
              {details.characteristics.map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              <div>
                <dt>Precio</dt>
                <dd>{formatMXN(product.priceCentavos)}</dd>
              </div>
            </dl>
          </div>
          <div className="product-buy">
            <AddToCart productId={product.id} name={product.name} />
            <Link className="btn btn-soft" href="/carrito">
              Ver carrito
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
