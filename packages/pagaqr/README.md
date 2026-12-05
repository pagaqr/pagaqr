# pagaqr

SDK de PagaQR para cobrar con CoDi a través de pey desde el servidor de la
tienda. La tienda aporta el pedido, su cuenta de pey y la persistencia.

**Responsable** · carril A. [Ver carriles](../../docs/development/carriles.md).

- [Instalación](#instalación)
- [Composición](#composición)
- [Rutas HTTP](#rutas-http)
- [Cronología del pedido](#cronología-del-pedido)
- [Garantías del pago](#garantías-del-pago)
- [Procedencia de los paquetes](#procedencia-de-los-paquetes)

## Instalación

Instala el SDK en un servidor Node.js 24 o posterior. El ejemplo usa PostgreSQL
y Fetch. En este corte, instala los tarballs locales de `pagaqr` y
`@pagaqr/postgres` de la misma revisión, junto con `pg`.
[Instalación desde el repositorio](../../README.md#a-mano).

Si tu tienda usa TypeScript, instala también `@types/pg` como dependencia de
desarrollo.

Aplica las migraciones con el rol dueño de las tablas antes de iniciar la
tienda. Configura un pool con el rol de aplicación y prepara el adaptador de
pedidos y la autorización de tu tienda. [Guía de PostgreSQL](../postgres/README.md).

## Composición

Arma estas dependencias en un módulo del servidor. Los cuatro bloques forman un
solo ejemplo.

```ts
import { createSafeLogger, systemClock } from "pagaqr";
import type { GatewayProfile, OrderSnapshotPort, PagaqrConfig, SafeLogEntry } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import { createFetchRoutes, createNoticeRoute, createNoticeVerifier } from "pagaqr/fetch";
import type { AuthorizeOrderAccess } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { createPostgresPersistence } from "@pagaqr/postgres";
import type { Pool } from "pg";
```

```ts
interface StoreDeps {
  config: PagaqrConfig;
  apiKey: string;
  gatewayProfile: GatewayProfile;
  apiKeyId: string;
  pool: Pool;
  orders: OrderSnapshotPort;
  writeLog: (entry: SafeLogEntry) => void;
  phoneKeySecret: string;
  storeOrigin: string;
  authorizeOrderAccess: AuthorizeOrderAccess;
}
```

```ts
export async function createStoreCheckout(store: StoreDeps) {
  const { config, apiKey, apiKeyId, pool, orders, writeLog, phoneKeySecret } = store;
  const { bankAccountId, gatewayBaseUrl, webhookSecrets } = config;
  const logger = createSafeLogger(writeLog);
  const deps = {
    config,
    startup: { apiKey, profile: store.gatewayProfile },
    verifyNotice: createNoticeVerifier(webhookSecrets),
    gateway: createPeyGateway({ baseUrl: gatewayBaseUrl, apiKey, bankAccountId }),
    persistence: createPostgresPersistence(pool),
    orders,
    store: { bankAccountId, apiKeyId },
    clock: systemClock,
    logger,
    phoneKeySecret,
  };
  const sdk = await createPagaqr(deps);
```

```ts
  const routes = createFetchRoutes(sdk, {
    storeOrigin: store.storeOrigin,
    authorizeOrderAccess: store.authorizeOrderAccess,
    logger,
    clock: systemClock,
  });
  const notice = createNoticeRoute(sdk);
  return { sdk, ...routes, notice };
}
```

| Dependencia | Qué aporta |
| --- | --- |
| `config`, `startup` y `store` | Modo, expiraciones, cuenta, CLABE aprobada y los datos de la misma llave de pey que usa la pasarela |
| `verifyNotice` y `gateway` | Verificación Standard Webhooks, creación de cobros y consultas autenticadas a pey. La cuenta de la pasarela coincide con la de `config` y `store` |
| `persistence` | Reserva, confirmación e historial atómicos mediante el pool de la tienda |
| `orders` | Foto actual del pedido desde el servidor, con versión, estado de cancelación y total en centavos enteros |
| `clock` y `logger` | Hora del servidor y diagnósticos con lista de campos permitidos por evento |
| `phoneKeySecret` | Secreto de al menos 32 bytes para derivar la clave del teléfono que se guarda |
| `limits` (opcional) | Límites de push y de tienda, y el interruptor de cobros nuevos. Por defecto se admiten tres intentos de push por teléfono en los últimos diez minutos y 60 intentos por tienda en la última hora. Ambos límites usan ventanas deslizantes |

Completa el perfil de la pasarela con la URL oficial y las listas de CLABEs y
secretos de prueba del proveedor. `PEY_PROFILE` de `pagaqr/pey` aporta los
tipos de transacción para ese perfil. Configura las credenciales en el servidor.
El arranque valida el runtime, la configuración, la cuenta activa y su CLABE.
`await createPagaqr(deps)` rechaza con `PagaqrStartupError` y su lista `codes`
ante una violación. Si la cuenta de `store` o de la pasarela difiere de
`config.bankAccountId`, devuelve `store_account_mismatch` o
`gateway_account_mismatch`, respectivamente. `PaymentGatewayPort.baseUrl`
debe coincidir exactamente con `config.gatewayBaseUrl`. Si difiere, devuelve
`gateway_url_mismatch` antes de consultar la cuenta. La llave de `startup.apiKey`,
con la que el arranque busca fugas en `NEXT_PUBLIC_*`, debe ser la credencial de
la pasarela: la pasarela la coteja sin exponer la suya y, si difiere, el arranque
se niega con `gateway_credential_mismatch`.
Registra la cuenta por API (`POST /bank-account`) con la misma llave para que
pey pueda leerla. Si la consulta responde 404, el SDK se niega a arrancar con
`bank_account_unavailable` en prueba y en producción.
Las opciones inválidas de composición, como un secreto corto para el hash del
teléfono, también impiden el arranque. [Rangos y entorno](../../docs/env-reference.md).

## Rutas HTTP

Registra los manejadores en el servidor de la tienda. Configura
`authorizeOrderAccess` para verificar quién puede acceder al pedido y devolver
un identificador de la sesión verificada por el servidor.

| Ruta de ejemplo | Manejador | Solicitud |
| --- | --- | --- |
| `POST /api/pagaqr/charge` | `charge(request)` | `Origin` exacto de la tienda, `orderId`, `orderVersion` y `channel`. `orderVersion` es la versión del pedido que vio el comprador: si cambió, responde `409 order_changed` antes de llamar a la pasarela. Para `push` incluye `phone` de 10 dígitos. Para `qr` se omite. El SDK obtiene el monto del pedido en el servidor |
| `GET /api/pagaqr/orders/:orderId/status` | `status(request, orderId)` | `{ state }`. Un pedido sin intento para su versión vigente es `pending`, o `cancelled` si la tienda lo canceló. Un intento vivo agrega su `channel`. Un intento vencido es `expired`, aunque la conciliación aún no lo haya marcado, y admite un cobro nuevo |
| `GET /api/pagaqr/orders/:orderId/qr` | `qr(request, orderId)` | Devuelve la imagen PNG del intento vigente |
| `GET /api/pagaqr/orders/:orderId/timeline` | `getOrderTimeline(orderId)` mediante la ruta de la tienda | Sesión del comprador. La demo sirve texto privado (`apps/demo/src/pagaqr/timeline.ts:46`) |
| `GET /api/pagaqr/cron` | Trabajo programado de la tienda | La demo verifica Bearer antes de conciliar y entregar (`apps/demo/src/pagaqr/cron.ts:21`) |
| `POST /api/pagaqr/webhooks/pey` | `notice(request)` | Entrega a la verificación el cuerpo crudo y las cabeceras de firma. Monta esta ruta antes de cualquier lector de JSON |

Las rutas responden con `Cache-Control: private, no-store`. Un pedido ajeno y
uno inexistente devuelven el mismo `404` en las rutas del comprador. La imagen
del QR y los celulares vistos por sesión se guardan en memoria por instancia de
forma predeterminada. En un despliegue *serverless* o con varias instancias,
pasa a `createFetchRoutes` los almacenes compartidos de `@pagaqr/postgres`:
`qrStore: createPostgresQrStore(pool)` y
`phoneSessions: createPostgresPhoneCounter(pool, secreto)`, con el mismo secreto
en todas las instancias. Sin ellos, la descarga del QR que llega a otra
instancia responde `404`.

Registra en pey la URL HTTPS canónica del aviso, sin barra final ni
redirecciones. Usa TLS 1.2 o superior y un certificado de una CA confiable.
Rechaza HTTP en el borde antes de que el cuerpo llegue a la aplicación.
Standard Webhooks considera `2xx` entrega exitosa y `3xx` fallo. Un `410`
indica retirar el destino. En pruebas, entrega un aviso sintético firmado
directamente por HTTPS y coteja el acuse esperado y el registro de recepción.
Reutiliza el manejador de avisos por instancia. Admite hasta ocho trabajos en
curso y devuelve `503` si el cupo está ocupado. Un aviso que agota su plazo
retiene el cupo hasta que termina su procesamiento. Con el registro de
constancias de PostgreSQL, un aviso que reutiliza su identificador con otros
bytes recibe `503` y emite `notice_receipt_conflict`. La constancia original
se conserva y la conciliación puede comprobar el pago por separado.

Mantén por entorno un inventario con URL, método, dueño, consumidor,
autorización, versión y estado de cada ruta o trabajo. Al retirarlo, quita
su registro en pey o el programador, revoca accesos y verifica el cierre.
El operador de la tienda es dueño de las rutas de comprador y del webhook.
Asigna al operador de pagos las interfaces de conciliación, entrega e
incidencias. Cualquier ruta que invoque `reconcile`, `takeOrdersToFulfill`
o `resolveIncident` exige autenticación y autorización operativas, separadas
de la sesión del comprador (`packages/pagaqr/src/ports/inbound.ts:61`).
Comprueba la ruta interna con y sin autorización y registra el resultado.

[Operación segura para la tienda](../../docs/compliance/operacion-segura.md).

## Cronología del pedido

En el servidor, `await sdk.getOrderTimeline(orderId)` devuelve las entradas
en orden de inserción. Cada entrada lleva `kind` y `occurredAt`, y puede incluir
el canal, el monto en centavos, la versión del pedido y un código de motivo.
Un pedido desconocido devuelve una lista vacía.

La tienda comprueba la pertenencia del pedido antes de consultar el puerto.
La demo enlaza a una vista de texto con la misma autorización de sesión que
la ruta de estado. Al implementar otro adaptador de persistencia, agrega
`getOrderTimeline` y escribe cada entrada en la transacción de su transición.
[Modelo de la cronología](../../docs/architecture.md#cronología-del-pedido).

## Garantías del pago

- **Arranque.** La cuenta de la tienda y `PaymentGatewayPort.bankAccountId`
  coinciden con `config.bankAccountId`. El puerto de pasarela expone ese
  identificador como `readonly`. Si una cuenta difiere, el arranque se niega
  con `store_account_mismatch` o `gateway_account_mismatch`. La fábrica
  captura la cuenta y la llave de la tienda, y el adaptador de pey captura
  la cuenta de cobro y su URL. Cambiar los objetos originales después del
  arranque conserva los valores capturados.
- **Cobro y confirmación.** La reserva atómica admite un intento activo por
  pedido. Si pey pudo haber creado el cobro, el intento bloquea otro hasta
  resolverse o vencer. La base confirma una sola vez y guarda los pagos
  adicionales como incidencias.
- **Aviso.** La firma se verifica sobre los bytes originales antes de interpretar
  el JSON. El SDK coteja el pago con la consulta autenticada de pey y aplica la
  decisión en la base.
- **Conciliación.** Ejecuta `await sdk.reconcile({})` desde un trabajo programado
  en el servidor para recuperar pagos cuyo aviso no llegó. Devuelve las
  confirmaciones o incidencias tal como quedaron en la base, incluidas
  `late_payment` y `duplicate_payment`. Un intento que nadie pagó sale de la
  conciliación cuando pasaron su vencimiento y la gracia de 30 minutos, y el
  listado de la cuenta cubre toda su vida. Mientras no la cubra, se sigue
  conciliando: nunca se pierde un pago.
- **Incidencias.** El dinero que llegó y no se confirmó (pago tardío, doble pago,
  monto distinto o cobro desconocido) se guarda como incidencia, una sola por
  transacción aunque la vean el aviso y el conciliador. Es la lista de trabajo de
  la tienda: `await sdk.listIncidents({ limit })` devuelve las pendientes, de la
  más antigua a la más reciente, y `await sdk.resolveIncident(incidentId)` marca
  una como resuelta para que no vuelva. Cada una emite además el evento
  `payment_incident` con su motivo. pey no tiene una operación de devolución: la
  tienda devuelve el dinero desde su banco y después la marca resuelta.
- **Entrega.** Retira pedidos pagados con `takeOrdersToFulfill(limit)`. Cada
  concesión dura cinco minutos. Haz la entrega de forma idempotente por pedido
  y, al terminar, llama a `acknowledgeFulfilled(orderId)`. Si la tienda no
  acusa, el pedido puede salir de nuevo al vencer la concesión. El primer
  acuse usa la hora del reloj inyectado y los siguientes conservan esa hora.

Consulta las fronteras y el recorrido completo en la
[arquitectura del SDK](../../docs/architecture.md).

## Procedencia de los paquetes

Consulta la [guía de verificación de versiones](https://github.com/pagaqr/pagaqr/blob/main/docs/runbooks/publicar-paquetes.md#verificar-y-completar-una-versión) para cotejar con npm las firmas, el flujo de release y el commit de una versión exacta.

## Recepción con una cola durable

`createQueuedNoticeHandler(deps, queue)`, en `pagaqr/app`, permite
desacoplar el ingreso del aviso de su conciliación con pey. Monta
`receive` con `createNoticeRoute` como `handlePaymentNotice`. Provee
una persistencia con `recordNoticeReceipt` y una cola privada con
`enqueue(work)`.

- Devuelve `durable` después de guardar el trabajo. Usa el identificador
  y la huella para reconocer reentregas. Devuelve `full` ante saturación
  para que el ingreso responda 503. Conserva capacidad y plazo de escritura
  acotados.
- Conserva el objeto serializable `AuthenticatedNoticeWork` íntegro.
  Tiene la hora en milisegundos, la constancia y los campos necesarios
  para cotejar el pago. Limita la escritura al receptor autenticado y la
  lectura a la tarea de procesamiento. Aplica el plazo y los permisos del
  expediente a la cola. Evita publicar `process` como ruta HTTP.
- Desde el trabajador, llama a `process(work)`. Acusa la entrega a la
  cola cuando devuelva `complete`. Con `retry`, programa otra entrega
  con espera creciente. Conserva una cola de incidencias y avisa al
  operador si se agota el presupuesto de reintentos. La deduplicación y
  la confirmación usan las mismas transacciones que `createNoticeHandler`.

Si el comercio requiere aprobar el celular de manera expresa, puede
implementar `authorizePhoneUse` en `createFetchRoutes`. El SDK llama al
control después de comprobar origen, cuerpo y sesión, antes de observar el
celular o emitir el cobro. El control recibe las cabeceras, el
identificador y la versión del pedido, la sesión autorizada y el instante.
