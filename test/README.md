# Pruebas de PagaQR

> Índice de las pruebas del repositorio: dónde vive cada batería, cómo se corre y
> qué se exige a una prueba nueva.
>
> **Última actualización:** 2026-12-01

---

## Principio

Las pruebas son la evidencia del producto. Cada control de seguridad se
demuestra con una prueba **y** con la mutación que la pone en rojo: una prueba
verde solo dice que el código pasa; la mutación dice que la prueba puede fallar
por lo que vigila.

## Dónde viven

Las pruebas viven junto al dueño de cada comportamiento:

| Ubicación | Batería (proyecto de Vitest) | Qué cubre |
| --- | --- | --- |
| `test/repo/` | `repo` | El repositorio: workspace, catálogo, perfiles, CI y documentación |
| `packages/pagaqr/test/unit/` | `pagaqr-unit` | Funciones puras del núcleo |
| `packages/pagaqr/test/types/` | `pagaqr-tipos` | Contratos de tipos (`*.test-d.ts`) |
| `packages/pagaqr/test/integration/` | `pagaqr-integracion` | Recorridos reales: build, procesos de Node, HTTP |
| `tools/arch-mutants/test/` | `arch-mutants` | Mutantes de las fronteras de la arquitectura |

Los adaptadores, Check, la demo y las herramientas añaden sus baterías al
crearlas, cada una con su proyecto en `vitest.config.ts` y su fila en la tabla
de perfiles.

## Cómo se corre

| Orden | Para qué |
| --- | --- |
| `pnpm vitest run --project <batería> <archivo>` | Durante el trabajo: solo lo tocado |
| `pnpm test` | Todas las baterías en una sola invocación |
| `pnpm verify` | Lo mismo que el CI |

Las corridas usan **perfiles de ejecución**, con `ligero` por defecto: ver
[execution-profiles.md](execution-profiles.md). Una sola corrida a la vez en la
máquina.

## Guías

- [testing-guidelines.md](testing-guidelines.md) - Cómo se escribe una prueba
- [testing-tools.md](testing-tools.md) - Herramientas y para qué sirve cada una
- [execution-profiles.md](execution-profiles.md) - Perfiles y workers
- [database-isolation.md](database-isolation.md) - Aislamiento de las bases de datos

## Requisitos para una prueba nueva

1. Vive en la batería de su dueño y la recoge un proyecto de Vitest (una
   selección vacía falla: no hay `passWithNoTests`).
2. Se ve roja por su aserción antes de la implementación.
3. Su nombre describe el comportamiento, en inglés, sin identificadores de
   planes ni tareas.
4. Si vigila un control de seguridad, tiene su mutación registrada.
