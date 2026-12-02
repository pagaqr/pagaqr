# Arquitectura de PagaQR

> Visión arquitectónica del sistema completo: contexto, patrón, estructura,
> fronteras y despliegue.
>
> **Última actualización:** 2026-12-01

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
- **Persistencia atómica:** el puerto no ofrece "leer y guardar"; cada operación
  se nombra por la garantía que da (`reserveCharge`, `recordEventOnce`,
  `confirmIfPending`, `recordIncident`, `findAttempt`, `countPushWithinWindow`).
  La confirmación única vive en la base de datos, no en memoria.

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
  solo admite transiciones que avanzan; `fulfillment_queued` y `expired` no
  tienen salida.
- **`validateConfig`** ([config.ts](../packages/pagaqr/src/core/config.ts))
  devuelve todas las violaciones a la vez.
  - **Siempre:** rechaza claves desconocidas (no existe una bandera para saltarse
    un control) y un entorno que no sea exactamente `production` o `test`, exige secretos de Standard Webhooks de 24 a 64 bytes, la cuenta
    bancaria y expiraciones de 360 s o más.
  - **En producción**, además, exige la URL oficial de la pasarela y la CLABE
    aprobada con su dígito de control, y rechaza los secretos y las CLABEs de
    prueba del proveedor.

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
`react-server`, y un guardián que lanza un error en el navegador.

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
