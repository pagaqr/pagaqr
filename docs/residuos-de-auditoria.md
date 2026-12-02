# Residuos de auditoría

> Lo que una auditoría de cierre encontró y no impedía cerrar: cada residuo
> tiene un ID estable, un responsable y la condición que lo sostiene. Un
> residuo cuya condición deja de cumplirse se reclasifica con el mismo ID.
>
> **Última actualización:** 2026-12-01

---

## Abiertos

| ID | Qué | Responsable | Se sostiene mientras |
| --- | --- | --- | --- |
| R-01 | Las pruebas de fronteras comprueban que la regla salta, no su severidad: una regla rebajada a `warn` seguiría pasando, y `lint:arch` y `lint` saldrían con 0 | Carril A | Ninguna regla de `.dependency-cruiser.cjs` ni del bloque del núcleo de `eslint.config.ts` baja de `error` |
| R-02 | `test/repo/ci.test.ts` compara los nombres de los jobs, no las órdenes que corren; y `"pnpm lint"` casa como subcadena con `"pnpm lint:arch"` | Carril B | `ci.yml` y el script `verify` no cambian sin revisión de la coordinación |
| R-03 | La dirección catálogo → tabla de `tools/check-catalog.mjs` no tiene prueba propia | Carril B | `check-catalog.mjs` no cambia |
| R-04 | `test/repo/readmes.test.ts` enumera a mano las herramientas y carpetas que exigen README | Carril A | No se añade una herramienta sin `package.json` |
| R-05 | La prueba de la selección de Vitest vacía acepta cualquier fallo, no el de «no hay ficheros» | Carril A | — |
| R-06 | Prettier (`pnpm format`) y `pnpm lint:md` no forman parte de `verify` ni del CI | Carril B | Se corren en cada validación de cierre |
| R-07 | Los tarballs no llevan `LICENSE` ni `NOTICE` (Apache-2.0 §4.a pide entregar la licencia) | Carril B (`tools/tarball-smoke`) | No se publica ninguna versión real |
| R-08 | `docs/architecture.md` describe los *peers* de los drivers que los manifiestos aún no declaran | Carril de cada adaptador | Los adaptadores siguen siendo esqueletos |
| R-09 | `.github/CODEOWNERS` no cubre `package.json`, `test/repo/`, `tsconfig*.json` ni `pnpm-workspace.yaml` | Jorge (protección de rama) | `main` no tiene protección de rama |
| R-10 | Los jobs `typecheck` y `arquitectura` del CI corren sin `dist/` | Carril B | Ningún paquete importa a otro fuera de `import type` resuelto por nombre |
| R-11 | El build de `@pagaqr/check` genera la entrada raíz, `pey-mock` y `cli`. Falta materializar `contracts/persistence` cuando se integre la suite de A | Carril A (suite) y coordinación (integración) | La suite de persistencia todavía no existe en `packages/check/src/contracts/persistence/` (ver [carriles](development/carriles.md)) |
| R-12 | El typecheck de `pagaqr-tipos` podría ver un mutante transitorio de `arch-mutants` | Carril A | No aparece un rojo intermitente; cada proyecto corre en su propio grupo de Vitest |
| R-13 | `const g = globalThis; g.Date.now()` evade las reglas del núcleo en ESLint | Carril A | — |
| R-14 | Una subida de Dependabot cambia el catálogo sin `versiones.md`, y `check:catalog` la pone en rojo | Carril B | Por diseño: cada subida se registra en la tabla |
| R-15 | Sin `publishConfig.access`, `prepack` ni *provenance* en los paquetes | Carril B (publicación) | No se publica |
| R-16 | Rutas de máquina en `carriles.md`, `Template version` en `docs/README.md` y `minimumReleaseAge` implícito | Carril A | — |
| R-17 | La primera receta de rotura del criterio del núcleo («quitar `type-only` del alcance») no aplica: la regla no filtra por tipo de dependencia | — | La otra receta (`tsPreCompilationDeps: false`) sí aplica y se midió |
| R-18 | El puerto entrega `paidAt?: Date`, pero el núcleo exige `paidAtMs: number`. Un relleno `?? 0` en la orquestación reabriría el pago tardío; lo seguro es `paidAt?.getTime()`, porque el núcleo trata lo ausente como pendiente | Carril A (orquestación) | La orquestación no existe; cuando exista, su prueba de pago tardío sin hora debe dar pendiente |
| R-19 | La cancelación del intento y la transacción que ya confirmó el pedido no tienen fuente en los puertos (`ChargeAttempt`, `OrderSnapshot` y `ConfirmResult`) | Carril A (persistencia y orquestación) | La orquestación no existe |
| R-20 | `ConfigPort` y la configuración que valida el núcleo no coinciden. `peyApiKey` daría `unknown_key`, el identificador de la llave no tiene fuente y el puerto nombra al proveedor | Carril A | La configuración no se arma todavía desde un puerto |
| R-21 | `PaymentGatewayPort` no tiene la consulta por cuenta bancaria, y el núcleo no distingue de dónde viene el `bankAccountId` de la evidencia | Carril A (adaptador de pey) | Ningún adaptador llena `bankAccountId` desde una consulta por identificador |
| R-21b | `@fast-check/vitest` no lo importa nadie, y su versión está exenta de la antigüedad mínima de pnpm | Carril A | Se retira o se usa en el siguiente trabajo del núcleo |
| R-22 | La sección de la decisión de `docs/architecture.md` no sitúa el pendiente «sin aviso ni cuenta en la consulta», que se evalúa tras la correspondencia | Carril A | — |
| R-23 | Faltan casos propios para un vencimiento o una hora de pago `Infinity` o `-Infinity`, y para los literales `base` y `tip` inexactos. El código actual los trata bien | Carril A | El guardia sigue siendo `Number.isFinite` y la lista de literales no cambia |
| R-24 | Faltan casos para un base64 con basura al final, una CLABE de 19 dígitos y una cuenta de solo espacios, y para la `key` de cada violación. El código actual los trata bien | Carril A | La expresión regular y los guardias no cambian |
| R-25 | Tipar el total del pedido como `number` compilaría | Carril A | El total sigue siendo `Centavos` |
| R-26 | La prueba de la mantisa enorme mide tiempo (500 ms) sin una cota en el código; puede ser frágil en un CI lento | Carril A | El CI la pasa; si falla una vez por tiempo, se quita la aserción de tiempo |
| R-27 | El nombre de la prueba del `confirmedTransactionId` nulo dice «is not confirmed» y espera `confirm` (quiere decir que el pedido no cuenta como confirmado) | Carril A | — |
