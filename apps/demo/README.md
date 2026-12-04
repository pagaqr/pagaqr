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
| `POST /api/pagaqr/charge` | Inicia el cobro de un pedido por QR o por push. Ver el contrato en el README de `pagaqr` |
| `GET /api/pagaqr/orders/[orderId]/status` y `/qr` | El estado del pago y la imagen del QR vigente |
| `POST /api/pagaqr/webhooks/pey` | El aviso firmado de pey |
| `GET /api/pagaqr/cron` | El trabajo programado que concilia y entrega; exige `Authorization: Bearer <CRON_SECRET>` |

Reglas que cumple el servidor:

- **El precio lo pone el catálogo.** Un cuerpo con cualquier campo de más, como un precio o un total, se rechaza con 400.
- **Límites:** de 1 a 10 piezas por producto, hasta 20 productos distintos y un total de hasta $1,000,000.00. Un pedido vacío nunca se crea.
- **Versión:** cada cambio sube la versión. Un cambio que deja el pedido igual no la sube.
- **Cancelado es final:** cambiar o cancelar un pedido cancelado responde 409.
- **Mismo 404:** un pedido inexistente, uno mal formado y uno de otra sesión reciben la misma respuesta.
- **El pedido es de su sesión:** crearlo emite una cookie de 128 bits (`HttpOnly`, `SameSite=Lax`; con `__Host-` y `Secure` en HTTPS). La página, el cambio y las rutas del pago solo responden a esa sesión. El pedido guarda la huella SHA-256 de la sesión, nunca la sesión.
- **Solo desde la tienda:** crear o cambiar un pedido exige que `Origin` sea el de la tienda.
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
    instance.ts       el único módulo que elige dónde viven los pedidos
    postgres-orders.ts los pedidos en PostgreSQL, con su esquema
    buyer-session.ts  la sesión del comprador y su huella
  pagaqr/         la composición del SDK, solo en el servidor
    config.ts         lee y valida las variables
    loader.ts         compone una vez por instancia y falla cerrado
    compose.ts        el SDK con Postgres y los almacenes compartidos
    access.ts         abre cada pedido solo a su sesión
    cron.ts           concilia y entrega, protegido por secreto
    checkout-props.ts las props del checkout, de una sola lectura del pedido
  proxy.ts        la CSP con nonce y las cabeceras de seguridad
```

- **Servidor y navegador:** los componentes cliente solo importan `formatMXN`, el carrito y `@pagaqr/checkout-react` por su nombre exacto. Una prueba recorre `src/` y falla si un componente cliente importa el SDK o el dominio, si algo lee variables `PEY_*`, o si aparece HTML crudo o un recurso externo.
- **Dónde viven los pedidos:** con `DATABASE_URL`, en PostgreSQL. Sin ella, en memoria y solo fuera de producción: se pierden al reiniciar. El repositorio vive en `globalThis` para que rutas y páginas, que Next carga por separado, lo compartan.
- **La composición del SDK** (`src/pagaqr/`) declara `server-only`; la prueba de fronteras impide que un componente cliente la alcance.
- **CSP:** cada documento recibe un *nonce* nuevo, y las páginas se renderizan por solicitud para llevarlo en sus scripts.
- **Imágenes:** son SVG locales en `public/products/`; la tienda no carga fuentes, scripts ni imágenes de otros dominios.

## Pagos

- **El componente de pago** está montado en la página del pedido. `checkoutPropsFor(order)` de `src/pagaqr/checkout-props.ts` le da `orderId`, `orderVersion` y `totalCentavos` de la misma lectura del pedido, y `merchantName` de `PAGAQR_MERCHANT_NAME`. Sin esa variable, la página no monta el pago y lo dice.
- **`createOrderSnapshotPort`** de `src/store/order-snapshot.ts` implementa el puerto `OrderSnapshotPort` del SDK sobre el repositorio de la tienda.

**Para correrla con pagos sin pey:** con el Postgres de pruebas del repositorio levantado:

```bash
pnpm -C apps/demo dev:pagos
```

- **Qué levanta:** el simulador de pey, la base `pagaqr_demo` y la tienda con variables de prueba.
- **Cómo pagar:** para pagar el último cobro como lo haría el banco, `curl -X POST http://127.0.0.1:3002/pay-latest`.

**Las pruebas de punta a punta:** `pnpm -C apps/demo e2e` construye la tienda para producción y la recorre en Chromium contra el simulador: QR y celular hasta «Pagado», la CSP, la privacidad y el vencimiento. Cómo instalar el navegador, en [las herramientas de prueba](../../test/testing-tools.md#chromium-para-la-demo).

**Las variables y el despliegue** están en el [runbook de despliegue](../../docs/runbooks/desplegar-la-demo.md).

## Bloqueo de la asociación de la sesión

El responsable resuelve el caso por el canal de privacidad y verifica la
titularidad antes de operar. Conserva fuera de la app la motivación, el
plazo aplicable y la comunicación al titular. Ejecuta primero
`pnpm -C apps/demo db:prepare` para crear el registro privado de bloqueos.

Desde una terminal administrativa con `PAGAQR_MIGRATOR_DATABASE_URL`
cargada por el operador, envía por la entrada estándar un JSON de cuatro
campos: `orderId`, `caseId` (UUID del expediente), `verifiedOwner`
(huella de la sesión ya cotejada) y `until` (fecha y hora de fin del
bloqueo en ISO 8601). Protege el documento de entrada con los permisos del
expediente. Evita copiar a la entrada el token de sesión, teléfono o
identificadores de pey.

```bash
node --conditions=react-server apps/demo/dev/privacy-blocks.mjs block < decision.json
node --conditions=react-server apps/demo/dev/privacy-blocks.mjs purge
```

El bloqueo devuelve `{"applied":true}` y retira el acceso ordinario al
pedido. La confirmación y la entrega conservan su estado. Un caso que no
corresponde al titular devuelve `{"applied":false}` con código 2. La
purga devuelve cuántas asociaciones vencidas suprimió. Ejecuta por lotes
hasta recibir cero. El rol de la aplicación carece de acceso al registro
privado y de permiso para ejecutar la operación.

Al restaurar una copia previa, mantén la app fuera de servicio mientras
reaplicas los bloqueos aprobados y compruebas el acceso. La purga de una
base activa abarca su asociación de sesión. Gestiona por separado las
copias, los plazos de conservación contractual o fiscal, y los datos
custodiados por otros responsables.

### Constancias del pedido y del celular

Al crear el pedido desde el carrito, la tienda coteja el total cotizado y
la versión de términos. Si cambiaron, devuelve conflicto para que el
comprador vuelva a revisar. La aceptación se guarda con la versión inicial
del pedido. Crear el pedido no emite un cobro. Un pedido sin constancia
válida permanece consultable. El cobro exige que la constancia coincida con
los términos, la versión y el total vigentes. Si editas la oferta, vuelve
a cotizar y aceptar desde el carrito para crear un pedido cobrable. La
constancia original y el historial de pagos se conservan.

Para el envío por CoDi al celular, la demo requiere la autorización
expresa del comprador para esa finalidad. Registra el aviso puesto a
disposición y luego la versión aceptada, con el pedido y la hora. El
canal QR está disponible sin esa manifestación. Una versión anterior del
aviso no habilita el envío.

### Exportación administrativa

Con el rol administrativo y los paquetes compilados, pasa un JSON con
solo `orderId` a la entrada estándar. Guarda la salida en un destino
privado, con acceso restringido al expediente.

```bash
node --conditions=react-server apps/demo/dev/privacy-blocks.mjs evidence < pedido.json > expediente.json
```

El registro de acceso guarda el rol de base, el instante y la operación.
El expediente y sus huellas quedan fuera de ese registro. La operación
se interrumpe si no puede escribir el asiento de acceso.

### Decisiones del responsable y ejercicios

Usa los comandos administrativos con un expediente autorizado. La salida
del trámite informa si se aplicó la operación. Guarda el expediente y la
comunicación fuera de la ruta pública. El operador determina los plazos y
verifica la identidad antes de ejecutar una decisión.

| Acción | Campos JSON de la entrada estándar |
| --- | --- |
| `register-case` | `caseId`, `orderId`, `verifiedOwner`, `right`, `receivedAt`, `respondBy` |
| `record-decision` | `caseId`, `decision`, `reason`, `decidedAt`, `communicatedAt`, `communicationRef` |
| `stop-phone` | `caseId`, `orderId`, `verifiedOwner`, `reason` (`revocation` u `opposition`) |
| `rectify` | `caseId`, `orderId`, `verifiedOwner`, `correctedOwner` |
| `release-hold` | `caseId`, `orderId`, `releaseCaseId` |
| `review-signal` | `caseId`, `signal` (objeto del colector autorizado o de un ejercicio identificado) |
| `verify-copy-exercise` | `caseId` del ejercicio, una vez comprobado que el rol ordinario carece del permiso |

El caso conserva su derecho, fecha de recepción, plazo, decisión y
referencia de comunicación. Envía la comunicación por el canal acordado
con el titular. Usa como referencia un UUID del expediente protegido.
Por ejemplo, `register-case` admite `access`, `rectification`,
`cancellation`, `opposition` y `revocation`. Los motivos de decisión
admitidos son `request_verified`, `contract_necessity`,
`legal_retention` e `insufficient_evidence`.

`stop-phone` retira el uso del celular para el pedido. El pago por QR
sigue sujeto a las condiciones ordinarias del pedido. `rectify` actualiza
la asociación a una sesión ya verificada y conserva el rastro previo.

Para una conservación contractual o legal, proporciona `basis` con
`contract` o `legal` al ejecutar `block`. `until` indica la fecha
de revisión. Usa `release-hold` cuando la revisión confirme que terminó
la obligación. Después ejecuta `purge` y coteja la constancia de la
liberación. La confirmación y la entrega se conservan por separado.

En un ejercicio de copia, registra el ámbito afectado en `signal.scope`.
`receipt_fingerprint` recomienda cotejar el recibo por el canal de la
tienda. `buyer_session_link` indica revisar accesos al pedido. Antes de
registrar el seguimiento, comprueba el rechazo del rol ordinario. La
comunicación de un incidente confirmado sigue el procedimiento de
privacidad y la decisión del responsable.

### Aclaraciones de pedidos

La página del pedido permite registrar una solicitud antes de abrir el
checkout. La app agrega un caso por pedido en PostgreSQL. Conserva la
fecha del primer envío al repetirlo. El operador consulta el expediente con
`support-cases` y un JSON de entrada `{"after":null}`. Para avanzar a
la siguiente página, envía en `after` el último identificador recibido.
El formulario conserva el enlace al correo para que el comprador aporte
detalles por separado.
