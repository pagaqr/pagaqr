import Link from "next/link";
import { catalog, TEST_CHARGE_PRODUCT, type Product } from "../store/catalog";
import { formatMXN } from "../store/money";
import { storeTerms } from "../store/store-terms";
import { AddToCart } from "./add-to-cart";
import { productDetails } from "./product-details";
import { RoastMeter } from "./roast-meter";
import { TestCharge } from "./test-charge";

function Sheets({ products }: { products: readonly Product[] }) {
  return (
    <ul className="sheets">
      {products.map((product) => {
        const details = productDetails[product.id];
        return (
          <li key={product.id} className="sheet">
            {details ? (
              <dl className="sheet-specs">
                <div>
                  <dt>{details.specs[0]?.label}</dt>
                  <dd>{details.specs[0]?.value}</dd>
                </div>
                {details.roast ? (
                  <div className="mid">
                    <dt>Tueste</dt>
                    <dd>
                      <RoastMeter level={details.roast} />
                    </dd>
                  </div>
                ) : null}
                <div className="end">
                  <dt>{details.specs[1]?.label}</dt>
                  <dd>{details.specs[1]?.value}</dd>
                </div>
              </dl>
            ) : null}
            <h3>
              <Link href={`/producto/${product.id}`}>{product.name}</Link>
            </h3>
            <div className="sheet-art">
              <img src={product.image} alt="" width={320} height={320} />
            </div>
            <div className="sheet-notes">
              <span>Notas</span>
              <p>{details?.notes ?? product.description}</p>
            </div>
            <div className="buy">
              <span className="price">{formatMXN(product.priceCentavos)}</span>
              <AddToCart productId={product.id} name={product.name} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const coffee = catalog.products.filter((p) => productDetails[p.id]?.roast);
const goods = catalog.products.filter((p) => !productDetails[p.id]?.roast);

// Present only with the pey test account; see catalogFor.
const testCharge = catalog.find(TEST_CHARGE_PRODUCT.id);

const FACTS = [
  ["Lote", "48"],
  ["Tostado", "Martes y viernes"],
  ["Orígenes", "Chiapas · Veracruz · Oaxaca"],
  ["Pago", "CoDi desde tu banco"],
] as const;

const STEPS = [
  ["Elige", "Arma tu carrito con el café y lo que necesites para prepararlo."],
  ["Crea tu pedido", "La tienda calcula el total con sus propios precios y te da un enlace a tu pedido."],
  ["Paga con CoDi", "Escaneas el código o aceptas el cobro en la app de tu banco. Sin tarjeta."],
] as const;

export default function CatalogPage() {
  const terms = storeTerms();
  return (
    <main>
      <section className="hero">
        <div className="container">
          <h1>Origen</h1>
          <div className="hero-tags caps" aria-hidden="true">
            <span>tueste</span>
            <span>grano</span>
            <span>sierra</span>
            <span>taza</span>
          </div>
          {testCharge && terms ? (
            <TestCharge
              product={{ id: testCharge.id, priceCentavos: testCharge.priceCentavos }}
              terms={terms}
            />
          ) : null}
        </div>
      </section>

      <section className="facts" aria-label="Este lote">
        <div className="container facts-grid">
          {FACTS.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="section" id="cafe" aria-labelledby="cafe-titulo">
        <div className="container">
          <div className="section-head">
            <h2 id="cafe-titulo">Elige tu café</h2>
            <p>
              Lotes de una sola finca,
              <br />
              tostados esta semana
            </p>
          </div>
          <Sheets products={coffee} />
          <div className="section-head second">
            <h2>Para prepararlo</h2>
            <p>Lo que usamos en el tostador</p>
          </div>
          <Sheets products={goods} />
          <div className="center">
            <a className="btn btn-soft" href="/carrito">
              Ir al carrito
            </a>
          </div>
        </div>
      </section>

      <section className="steps" aria-labelledby="pasos-titulo">
        <div className="container">
          <div className="section-head">
            <h2 id="pasos-titulo">Cómo compras</h2>
            <p>Sin tarjeta y sin cuenta</p>
          </div>
          <ol className="steps-grid">
            {STEPS.map(([title, text], index) => (
              <li key={title}>
                <span className="step-num">{String(index + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="statement" id="tueste" aria-labelledby="tueste-titulo">
        <div className="container">
          <div className="section-label">
            <span>Sobre el tueste</span>
          </div>
          <h2 id="tueste-titulo">
            Queremos que en tu taza se note <span className="light">la sierra donde creció el grano</span>, no
            el tostador <span className="light">que lo tocó al final</span>.
          </h2>
        </div>
      </section>
    </main>
  );
}
