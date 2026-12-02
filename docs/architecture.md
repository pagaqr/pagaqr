# Arquitectura de PagaQR

> Visión arquitectónica del sistema completo: contexto, patrón, estructura,
> fronteras y despliegue.
>
> **Última actualización:** 2026-12-02

---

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

## El aviso de pago

`createNoticeHandler` ([notice-handler.ts](../packages/pagaqr/src/app/notice-handler.ts))
recorre el aviso en un orden que la tienda no puede alterar:

1. **Tamaño:** un cuerpo de más de 64 KiB recibe `413` antes de cualquier otra
   cosa.
2. **Firma:** `verifyNotice` ([fetch](../packages/pagaqr/src/adapters/fetch/index.ts))
   la comprueba con la librería oficial de Standard Webhooks sobre los bytes tal
   como llegaron, con la lista de secretos para que una rotación se solape. Una
   firma inválida recibe `401`, no toca la persistencia y emite el evento
   `notice_signature_invalid`, sin el id que eligió el remitente.
3. **Lectura:** el adaptador de pey solo reconoce los dos tipos de pago que pey
   documenta y conserva el monto como su literal exacto.
4. **Consulta:** la decisión se toma con la consulta autenticada de la
   pasarela, hecha antes de abrir la transacción.
5. **Aplicación:** el aviso, la confirmación o la incidencia, y la orden de
   entrega se escriben en una sola transacción.

**Un aviso auténtico que no liquida nada recibe `2xx`.** Así ocurre con una
forma desconocida o un cobro que la tienda no conoce: su id queda registrado una
vez y no hay transición. Un `4xx` haría que pey reintentara sin fin, y el dinero
ya llegó. Solo un fallo de almacenamiento recibe `503`, para que pey reintente.

## La persistencia

El puerto ([outbound.ts](../packages/pagaqr/src/ports/outbound.ts)) solo tiene
operaciones atómicas. `@pagaqr/postgres` las implementa
([persistence.ts](../packages/postgres/src/persistence.ts)), y cada una se
sostiene con una restricción de la base:

| Garantía | Dónde vive |
| --- | --- |
| Un solo intento activo por pedido | Índice único parcial sobre los intentos pendientes, emitidos o inciertos y no cancelados |
| Un aviso se aplica una vez | Clave primaria del id del aviso; `recordNotice` y `applyNotice` lo consumen igual |
| Un pedido se confirma una vez, y una transacción confirma un solo pedido | Clave primaria del pedido y `UNIQUE` de la transacción en las confirmaciones |
| La confirmación y su orden de entrega van juntas | La misma transacción; la orden se entrega una sola vez con `FOR UPDATE SKIP LOCKED` |
| Una reserva y una confirmación del mismo pedido no se intercalan | Un candado de transacción por pedido (`pg_advisory_xact_lock`) |

Otras reglas que la base hace cumplir:

- **La reserva** se niega con el motivo exacto: intento activo, límite de push,
  pedido pagado o pedido cancelado. Una versión nueva del pedido, o su
  cancelación, cancela el intento activo aunque la reserva se rechace.
- **Un intento vencido ya no bloquea.** Uno incierto sí, hasta su vencimiento,
  porque el cobro pudo llegar a la pasarela.
- **El límite de push** se cuenta dentro de la transacción que reserva, por
  ventana fija y por clave del teléfono. La base nunca recibe el número, solo esa
  clave derivada.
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

## Paquetes

Ver [ADR 0002](decisions/0002-empaquetado-hibrido.md).

| Paquete | Contenido | Depende de |
| --- | --- | --- |
| `pagaqr` | Núcleo, puertos, recorridos completos, adaptadores Fetch y pey | `server-only` |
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
