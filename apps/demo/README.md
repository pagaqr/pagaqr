# @pagaqr/demo

Tienda de demostración en Next.js que instala PagaQR de extremo a extremo. Es la app que se despliega en Vercel, Netlify, Docker y Cloud Run.

- **Responsable (ver `docs/development/carriles.md`):** carril A (destinos de despliegue: B).

La tienda se llama **Origen** y es inventada: vende cinco productos de café y no envía nada. Sirve para mostrar un cobro con CoDi sobre un pedido que calcula el servidor.

- [Cómo correrla](#cómo-correrla)
- [Qué hace](#qué-hace)
- [Cómo se organiza](#cómo-se-organiza)
- [Qué falta para cobrar](#qué-falta-para-cobrar)

## Cómo correrla

Desde la raíz del repositorio, con las versiones de `.node-version` y pnpm:

```bash
pnpm install --frozen-lockfile
pnpm -C apps/demo dev
```

La tienda queda en `http://localhost:3000`. `dev` y `build` compilan antes `pagaqr` y `@pagaqr/checkout-react`. Para revisar las pantallas del pago sin credenciales, abre `http://localhost:3000/vista-de-pago` y elige un escenario. Para el build de producción usa `pnpm -C apps/demo build`.

Sus pruebas son tres baterías de Vitest:

```bash
pnpm vitest run --project demo-unit
pnpm vitest run --project demo-tipos
pnpm vitest run --project demo-integracion
```

`demo-integracion` incluye un build completo de Next, así que tarda alrededor de un minuto.

## Qué hace

| Página o ruta | Qué hace |
| --- | --- |
| `/` | Catálogo. Los precios salen del servidor y se muestran con `formatMXN`. |
| `/carrito` | Carrito guardado en `localStorage`, solo con producto y cantidad. «Crear pedido» lo manda al servidor. |
| `/pedido/[orderId]` | Líneas y total del pedido. Si está abierto, monta `PagaqrCheckout` dentro de `data-slot="checkout"`; si está cancelado, solo dice «Cancelado». |
| `/vista-de-pago` | Solo en desarrollo: el checkout con un doble del servidor y un selector de cada estado y error. En producción responde 404. |
| `POST /api/store/orders` | Crea el pedido. Acepta solo `{ items: [{ productId, quantity }] }` y responde 201. |
| `PATCH /api/store/orders/[orderId]` | Cambia las líneas con `{ items }` o cancela con `{ cancel: true }`. |

Reglas que cumple el servidor:

- **El precio lo pone el catálogo.** Un cuerpo con cualquier campo de más, como un precio o un total, se rechaza con 400.
- **Límites:** de 1 a 10 piezas por producto, hasta 20 productos distintos y un total de hasta $1,000,000.00. Un pedido vacío nunca se crea.
- **Versión:** cada cambio sube la versión. Un cambio que deja el pedido igual no la sube.
- **Cancelado es final:** cambiar o cancelar un pedido cancelado responde 409.
- **Mismo 404:** un pedido inexistente y un identificador mal formado reciben la misma respuesta.
- **Identificadores:** 128 bits aleatorios en base64url; no llevan fecha ni datos de la persona.

## Cómo se organiza

```text
src/
  app/            páginas y rutas de Next
  store/          dominio de la tienda, sin Next
    catalog.ts        productos validados al cargar
    orders.ts         crear, cambiar y cancelar, como funciones puras
    order-service.ts  orquesta el repositorio con versión esperada
    order-snapshot.ts lo que lee el SDK: versión, total y si está cancelado
    instance.ts       el único módulo que conoce el almacenamiento en memoria
```

- **Servidor y navegador:** los componentes cliente solo importan `formatMXN`, el carrito y `@pagaqr/checkout-react` por su nombre exacto. Una prueba recorre `src/` y falla si un componente cliente importa el SDK o el dominio, si algo lee variables `PEY_*`, o si aparece HTML crudo o un recurso externo.
- **Pedidos en memoria:** el repositorio vive en `globalThis` para que rutas y páginas, que Next carga por separado, vean los mismos pedidos. Se pierden al reiniciar el servidor.
- **Imágenes:** son SVG locales en `public/products/`; la tienda no carga fuentes, scripts ni imágenes de otros dominios.

## Qué falta para cobrar

- **El componente de pago** ya está montado: recibe `orderId`, `orderVersion` y `totalCentavos` de la misma lectura del pedido, y `merchantName` de `src/store/merchant.ts`. Las rutas del pago (`src/app/api/pagaqr/`) y la composición del SDK (`src/pagaqr/`) son de otro carril.
- **`createOrderSnapshotPort`** de `src/store/order-snapshot.ts` ya implementa el puerto `OrderSnapshotPort` del SDK sobre el repositorio de la tienda.
- **Persistencia real:** para producción, `instance.ts` cambia el repositorio en memoria por uno con base de datos.
