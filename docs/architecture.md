# Arquitectura de PagaQR

> Visión arquitectónica del sistema completo: contexto, patrón, estructura,
> fronteras y despliegue.
>
> **Última actualización:** 2026-12-02

---

## Contenido

- [Contexto](#contexto)
- [Patrón y fronteras](#patrón-hexagonal-con-núcleo-funcional)
- [El núcleo](#el-núcleo)
- [Composición y arranque](#composición-y-arranque)
- [El cobro](#el-cobro)
- [El aviso de pago](#el-aviso-de-pago)
- [La conciliación](#la-conciliación)
- [La entrega](#la-entrega)
- [Rutas HTTP](#rutas-http)
- [La persistencia](#la-persistencia)
- [Paquetes](#paquetes)
- [Pruebas](#pruebas)

## Contexto

PagaQR es un **SDK que cada comercio instala en su propia tienda** para cobrar
con CoDi a través del API de pey. Cada tienda usa su propia cuenta, su API key y
su webhook; no existe un servidor de PagaQR en el camino del pago.

| Quién protege qué | |
| --- | --- |
| **Banco del pagador** | Autentica y autoriza el pago |
| **Banco de México (CoDi, SPEI)** | Liquida la transferencia |
| **pey** | Crea el cobro y firma el aviso de pago (Standard Webhooks) |
| **PagaQR, en la tienda** | Verifica la firma, coteja el pago contra el pedido en centavos exactos, confirma una sola vez, deja rastro y se prueba a sí mismo en cada cambio |

## Patrón: hexagonal con núcleo funcional

Ver [ADR 0001](decisions/0001-arquitectura-hexagonal-con-nucleo-funcional.md).

```text
HTTP (Fetch, Express)          pey · PostgreSQL · MySQL · MongoDB · DynamoDB
        │                                      ▲
        ▼                                      │
  puertos de entrada ──► orquestación ──► puertos de salida
                              │
                              ▼
                      núcleo funcional
          (decisión del pago, estados, centavos: solo valores)
```

- **Núcleo** (`packages/pagaqr/src/core/`): una función de decisión pura
  (confirmar, incidencia o pendiente), la máquina de estados del pago y los
  centavos exactos. Sin `fetch`, sin `process`, sin `Date`.
- **Puertos** (`packages/pagaqr/src/ports/`): de entrada (iniciar un cobro,
  procesar un aviso, conciliar, consultar el estado) y de salida (pasarela CoDi,
  persistencia atómica, foto del pedido, reloj, logs y configuración).
- **Persistencia atómica:** el puerto no ofrece «leer y luego guardar»; cada
  operación se nombra por la garantía que da y es una sola transacción. Las
  garantías viven en la base de datos, no en memoria (ver
  [La persistencia](#la-persistencia)).

## El núcleo

El núcleo no conoce los puertos ni a pey: recibe valores que arma la orquestación
y devuelve valores. Los datos del proveedor (URL oficial, CLABE y secretos de
prueba, `payableType` por canal) entran por un `GatewayProfile` que aporta el
adaptador de la pasarela.

### Montos exactos

`parseCentavosLiteral` ([money.ts](../packages/pagaqr/src/core/money.ts))
convierte el literal de un número JSON (tal como llega en el cuerpo crudo) a
`Centavos` solo si es exacto al centavo:

- **Se valida como texto,** sin pasar por coma flotante. `"0.0100000000000000001"`
  es `0.01` como `Number`, y aun así se rechaza.
- **Las cotas** del exponente y del rango se comprueban antes de calcular.
- **El total de la tienda** entra por `centavos`, que solo admite enteros seguros
  no negativos.

### La decisión de un pago

`decidePayment` ([decision.ts](../packages/pagaqr/src/core/decision.ts)) nunca
rechaza dinero que ya llegó: si falta evidencia, el pedido queda **pendiente**; si
algo no cuadra, abre una **incidencia** con su motivo. Se coteja contra la consulta
autenticada de la pasarela, no contra el aviso, que no trae el desglose.

Sin transacción, con una que no está `PAID` o sin una hora de pago válida, decide
pendiente antes que cualquier incidencia. Después, el primer motivo que falla, en este orden, es el que se
informa. Un identificador vacío o ausente nunca cuenta como coincidencia, aunque
falte en los dos lados:

| # | Motivo | Cuándo |
| ---: | --- | --- |
| 1 | `unknown_attempt` / `account_mismatch` | El pago no corresponde al intento reservado, o no llegó a la cuenta y la llave de la tienda |
| 2 | `unexpected_transaction_kind` | No es CoDi, en MXN y del `payableType` del canal |
| 3 | `duplicate_payment` | Otra transacción ya confirmó el pedido (la reentrega de la misma confirma de nuevo; la base la deja en una) |
| 4 | `stale_order_version` | El intento es de una versión anterior del pedido |
| 5 | `late_payment` | Pagado después del vencimiento, o sobre un intento cancelado |
| 6 | `inexact_amount` | Algún literal de monto no es exacto al centavo |
| 7 | `breakdown_missing` | La consulta no trae `base`; `amount` nunca la sustituye |
| 8 | `notice_and_query_mismatch` | El aviso firmado y la consulta reportan montos distintos |
| 9 | `inconsistent_breakdown` | `amount` no es `base + tip + fee` |
| 10 | `invalid_order_total` | El total que entrega la tienda no es un número entero y seguro de centavos |
| 11 | `amount_short` / `amount_excess` | `base` no es el total del pedido |
| 12 | `unexpected_fee_or_tip` | Al pagador se le cobró propina o comisión |

Si todo cuadra, confirma con el monto exacto. Una comisión que la pasarela retiene
al comercio (`applicationFee`) confirma igual, con la alerta
`application_fee_charged`.

### Estados y configuración

- **`nextPaymentState`** ([payment.ts](../packages/pagaqr/src/core/payment.ts))
  solo admite transiciones que avanzan. Un intento pendiente, emitido o incierto
  puede cancelarse; `fulfillment_queued`, `expired` y `cancelled` no tienen
  salida.
- **`validateConfig`** ([config.ts](../packages/pagaqr/src/core/config.ts))
  devuelve todas las violaciones a la vez.
  - **Siempre:** rechaza claves desconocidas (no existe una bandera para saltarse
    un control) y un entorno que no sea exactamente `production` o `test`, exige secretos de Standard Webhooks de 24 a 64 bytes, la cuenta
    bancaria y expiraciones de 360 s o más.
  - **En producción**, además, exige la URL oficial de la pasarela y la CLABE
    aprobada con su dígito de control, y rechaza los secretos y las CLABEs de
    prueba del proveedor.

## Composición y arranque

`pagaqr/app` exporta `createPagaqr`. La fábrica se arma en
[`src/composition/`](../packages/pagaqr/src/composition/), junto con la
composición del manejador de avisos. Ahí se conectan los adaptadores de
configuración y logger. `src/app/` coordina el flujo a través de puertos y el
núcleo decide sobre los valores que recibe.

La tienda entrega su pasarela, verificador de firma, persistencia, lector de
pedidos, reloj y logger. Antes de devolver el puerto, `await createPagaqr(deps)`
valida la configuración y el runtime. Si `PaymentGatewayPort.baseUrl` difiere
de `config.gatewayBaseUrl`, informa `gateway_url_mismatch` antes de consultar
la cuenta de pey. También coteja `config.bankAccountId` con `store.bankAccountId`
y `gateway.bankAccountId`. Una diferencia se informa en
`PagaqrStartupError.codes` como `store_account_mismatch` o
`gateway_account_mismatch`. Una cuenta inactiva o una CLABE distinta de la
aprobada también impiden devolver el puerto.

La fábrica copia la cuenta y el id de llave de la tienda. El adaptador de
pey captura la cuenta y la URL que usa en sus peticiones. El mismo logger
validado atiende los avisos, el conciliador y las rutas.

## El cobro

`startCharge` lee la foto del pedido en el servidor y toma de ahí el monto en
centavos. La base reserva el intento antes de llamar a la pasarela. Sus
restricciones impiden iniciar un segundo cobro para el mismo pedido mientras
el intento siga activo, incluso entre instancias de la tienda.

El intento viaja como referencia del cobro. Si la pasarela confirma la emisión,
el SDK guarda su identificador. Si hay un rechazo definitivo, libera la
reserva. Si el resultado es incierto, conserva el intento hasta que se
resuelva o venza y permite localizarlo con la referencia. `getOrderStatus`
lee la base sin llamar a pey.

## El aviso de pago

`createNoticeRoute` recibe el `POST` de pey y entrega al puerto el cuerpo
crudo y las cabeceras. `createNoticeHandler`
([notice-handler.ts](../packages/pagaqr/src/app/notice-handler.ts)) aplica estos
controles en orden.

1. **Tamaño.** Una vez recibido, un cuerpo de más de 64 KiB recibe `413` antes
   de la verificación de firma y de escribir en la base.
2. **Firma.** `verifyNotice` la comprueba con Standard Webhooks sobre los bytes
   originales. La lista de secretos permite verificar una rotación en la que
   coinciden ambas llaves. Una firma inválida recibe `401` sin tocar la base y
   emite `notice_signature_invalid` sin el id que eligió el remitente.
3. **Lectura.** El adaptador reconoce los avisos de pago que pey documenta y
   conserva el monto como literal exacto.
4. **Consulta.** Usa la consulta autenticada de la transacción como evidencia
   antes de aplicar la decisión. Si un cobro incierto todavía carece del
   identificador de pey, busca su intento por la referencia de la consulta.
5. **Aplicación.** Registra el aviso y aplica la confirmación o la incidencia.
   La confirmación y su orden de entrega se guardan en la misma transacción.

Un aviso auténtico que no liquida nada recibe `2xx`. Una forma desconocida
deja su id registrado y un pago de un cobro desconocido queda como incidencia.
Un fallo de persistencia en el manejo del aviso recibe `503` para admitir
reentregas. El id del aviso y la restricción de confirmación impiden volver
a aplicar la misma decisión.

## La conciliación

La tienda ejecuta `reconcile({})` periódicamente para recuperar pagos cuyo
aviso no llegó. El conciliador mira los intentos pendientes de resolver,
incluidos los vencidos en los últimos 30 minutos. Consulta las transacciones
autenticadas de la cuenta bancaria de la tienda y coteja cada intento por id
de cobro o por su referencia si la creación quedó incierta. Recorre hasta 50
páginas y para si el cursor se repite. Ante evidencia insuficiente, conserva
el intento pendiente de decisión. Una confirmación o incidencia se aplica de
forma atómica en la base. El conciliador devuelve el resultado guardado. Si
la base informa que el intento ya no está pendiente, devuelve `late_payment`.
Si otra transacción confirmó primero, devuelve `duplicate_payment`. Usa la
misma conversión de resultados que el manejador de avisos.

## La entrega

La persistencia registra una orden de entrega junto con la confirmación.
`takeOrdersToFulfill(limit)` la concede por cinco minutos a un consumidor.
El consumidor entrega de forma idempotente por pedido y luego llama a
`acknowledgeFulfilled(orderId)`. Si la concesión vence sin acuse, otro
consumidor puede retomarla. El acuse impide que la orden vuelva a salir. El SDK
envía el instante del `ClockPort` en `acknowledgeFulfillment({ orderId, now })`.
PostgreSQL conserva la hora del primer acuse.

## Rutas HTTP

`createFetchRoutes` traduce `Request` a llamadas del puerto de entrada y
devuelve `Response`. La tienda monta el `POST` de cobro y los `GET` del
estado y de la imagen. El cobro exige el `Origin` de la tienda y valida un
cuerpo que admite el pedido, el canal y el teléfono para push. Las tres rutas
exigen `authorizeOrderAccess`. Un pedido ajeno responde con el mismo `404` de
uno inexistente.

La imagen se sirve como PNG únicamente para el cobro vigente y sin vencer.
Las rutas del comprador y la ruta separada de aviso responden con
`Cache-Control: private, no-store`. La tienda conserva los bytes originales
al entregar el `Request` del aviso. [Ejemplo de las rutas](../packages/pagaqr/README.md#rutas-http).

## La persistencia

El puerto ([outbound.ts](../packages/pagaqr/src/ports/outbound.ts)) solo tiene
operaciones atómicas. `@pagaqr/postgres` las implementa
([persistence.ts](../packages/postgres/src/persistence.ts)), y cada una se
sostiene con una restricción de la base. Todas las transacciones que abre el
adaptador de persistencia usan `READ COMMITTED` de forma explícita, sea cual
sea el aislamiento predeterminado de la base. Tras esperar un candado, la
siguiente consulta ve lo que ya confirmó la transacción anterior.

| Garantía | Dónde vive |
| --- | --- |
| Un solo intento activo por pedido | Índice único parcial sobre los intentos pendientes, emitidos o inciertos y no cancelados |
| Un aviso se aplica una vez | Clave primaria del id del aviso; `recordNotice` y `applyNotice` lo consumen igual |
| Un pedido se confirma una vez, y una transacción confirma un solo pedido | Clave primaria del pedido y `UNIQUE` de la transacción en las confirmaciones |
| La confirmación y su orden de entrega van juntas | La misma transacción registra la confirmación y la orden. Cada retiro concede la orden con `FOR UPDATE SKIP LOCKED` |
| Una reserva y una confirmación del mismo pedido no se intercalan | Un candado de transacción por pedido (`pg_advisory_xact_lock`) |

Otras reglas que la base hace cumplir:

- **La reserva** se niega con el motivo exacto: intento activo, límite de push,
  pedido pagado o pedido cancelado. Una versión nueva del pedido, o su
  cancelación, cancela el intento activo aunque la reserva se rechace.
- **Un intento vencido ya no bloquea.** Uno incierto sí, hasta su vencimiento,
  porque el cobro pudo llegar a la pasarela.
- **Los límites de push y de tienda** cuentan los intentos dentro de la
  transacción que reserva. Cada ventana se desplaza con el reloj inyectado y
  cuenta intentos con `created_at > now - windowMs`. El límite de push agrupa
  por clave derivada del teléfono. El de tienda cuenta todos los intentos.
  Los candados de transacción serializan las reservas por teléfono o tienda.
  PostgreSQL usa índices de los intentos. La migración de ventana deslizante
  retira las tablas de contadores.
- **El dinero nunca se pierde:** un segundo pago del pedido es la incidencia
  `duplicate_payment`, y un pago sobre un intento que ya no está pendiente es
  `late_payment`.
- **La historia es de solo inserción para la aplicación.**
  `grantApplicationRole` concede al rol con que conecta la tienda solo lo que el
  adaptador usa: inserción en avisos, incidencias y confirmaciones, y
  actualización únicamente de las columnas del ciclo de vida. Las migraciones
  corren con el dueño de las tablas.

**La suite de contrato** (`@pagaqr/check/contracts/persistence`) fija estas
garantías para cualquier adaptador. `@pagaqr/postgres` la pasa como dueño y como
rol de aplicación, y la concurrencia se prueba con conexiones reales intercaladas.

### Cronología del pedido

La migración `008_order_timeline.sql` crea `pagaqr_order_timeline`. Una secuencia
da el orden de inserción y el índice de pedido permite leerlo aunque coincidan
los instantes o retroceda el reloj.

| Campo | Qué registra |
| --- | --- |
| `entry_id`, `order_id` | Posición de inserción y pedido de la tienda |
| `occurred_at`, `kind` | Instante y tipo de transición |
| `channel`, `order_version` | Canal y versión, al reservar |
| `amount` | Monto en centavos enteros, al reservar o confirmar |
| `reason` | Código de cancelación o incidencia |

El rol de aplicación recibe lectura e inserción. La transición y su entrada
se revierten juntas si falla cualquiera. Un aviso repetido, una concesión
renovada o un acuse repetido no agregan movimientos. La cronología empieza al
aplicar la migración. El primer préstamo de entrega registra la entrada a la
cola, después de la confirmación. El vencimiento entra al rastro cuando se
persiste el cambio de estado. Las incidencias sin un pedido identificado se
consultan en la lista de trabajo.

Los puertos leen con `getOrderTimeline(orderId)`. El comprador accede desde
su pedido por una ruta que coteja la misma sesión que la ruta de estado.
La respuesta es texto plano y lleva `Cache-Control: private, no-store`. Los
datos del celular, la cuenta, el aviso y la pasarela quedan fuera de esta tabla.

## Paquetes

Ver [ADR 0002](decisions/0002-empaquetado-hibrido.md).

| Paquete | Contenido | Depende de |
| --- | --- | --- |
| `pagaqr` | Núcleo, puertos, recorridos completos, adaptadores Fetch y pey | `server-only`, `standardwebhooks`, `zod`, `qrcode` |
| `@pagaqr/postgres`, `mysql`, `mongodb`, `dynamodb` | Adaptador de persistencia y sus migraciones | `pagaqr` y su driver (peers) |
| `@pagaqr/express` | Adaptador HTTP | `pagaqr` y `express` (peers) |
| `@pagaqr/checkout-react` | Checkout del comprador | Solo tipos de `pagaqr` |
| `@pagaqr/check` | Verificación, solo desarrollo | — |
| `@pagaqr/mcp` | Instalador para asistentes | — |

`pagaqr` expone entradas por condición: el código real para Node y
`react-server`, y un guardián que lanza un error en el navegador. Las subrutas
`pagaqr/pey`, `pagaqr/fetch` y `pagaqr/app` siguen la misma regla.

## Fronteras que se hacen cumplir

Ver [ADR 0003](decisions/0003-fronteras-con-dependency-cruiser.md). Tres capas,
cada una con mutantes en `tools/arch-mutants/` que demuestran que fallan:

| Capa | Qué impide |
| --- | --- |
| `dependency-cruiser` (`.dependency-cruiser.cjs`) | Que el núcleo importe adaptadores, otros paquetes o módulos de Node (también con `import type`); que el código de producción alcance `@pagaqr/check` o una `devDependency`, ni siquiera de forma transitiva; que el checkout importe valores del SDK |
| ESLint (`eslint.config.ts`) | Que el núcleo use `fetch`, `process` o `Date`, también por `globalThis`, y `Date` como tipo |
| `packages/pagaqr/tsconfig.core.json` | Que el núcleo compile con acceso a APIs de Node o del DOM |

## Pruebas

Ver [test/README.md](../test/README.md). Cada control se demuestra con una
prueba y con la mutación que la pone en rojo; las corridas usan perfiles de
ejecución, con `ligero` por defecto.

## Despliegue

El SDK corre donde corra la tienda. Los destinos de referencia de la demo son
Vercel, Netlify, un contenedor Docker y Cloud Run.

## Seguridad

Ver [SECURITY.md](../SECURITY.md).

## Línea base de carga en la pila de prueba

La [prueba de carga de la pila](../test/repo/docker-load.test.ts) usa las imágenes de referencia, PostgreSQL aislado y pey simulado. Corre con concurrencia 2, 12 órdenes distintas y dos avisos firmados por orden. Se verifica que la base guarde una confirmación por orden.

| Operación | Muestras | p50 | p95 |
| --- | ---: | ---: | ---: |
| Emitir un QR | 12 | 15.42 ms | 62.40 ms |
| Procesar un aviso | 24 | 7.71 ms | 27.73 ms |

Medición del 3 de diciembre de 2026 en Docker Desktop y perfil ligero, sin errores. La latencia de emisión se mide desde la petición de la prueba y la del aviso dentro del simulador. Para repetirla, ejecuta `pnpm vitest run --project repo-docker test/repo/docker-load.test.ts`. Define `PAGAQR_LOAD_REPORT` si necesitas el JSON. Usa como referencia inicial local de p95 250 ms para emisión y 150 ms para el aviso. Los tiempos del proveedor y los del alojamiento se miden aparte.
