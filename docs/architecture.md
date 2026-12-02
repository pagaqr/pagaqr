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
