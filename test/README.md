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
| `test/repo/` | `repo` | Workspace, catálogo, perfiles, CI y referencias de evidencia de cumplimiento |
| `packages/pagaqr/test/unit/` | `pagaqr-unit` | Núcleo y adaptadores con pruebas unitarias |
| `packages/pagaqr/test/types/` | `pagaqr-tipos` | Contratos de tipos del SDK |
| `packages/pagaqr/test/integration/` | `pagaqr-integracion` | Build, procesos Node y recorridos HTTP |
| `tools/arch-mutants/test/` | `arch-mutants` | Mutantes de fronteras arquitectónicas |
| `packages/check/test/integration/` | `check-pey-mock` | Interfaz y HTTP del simulador de pey |
| `packages/check/test/types/` | `check-pey-types` | Contrato TypeScript del simulador |
| `packages/check/test/contract/` e `integration/` | `check-pey-contract` | Protocolo de pey, fallas y avisos firmados |
| `packages/check/test/integration/` | `check-verification` | CLI, manifiesto y perfiles del verificador |
| `packages/check/test/integration/` | `check-mutants` | Atribución y restauración de mutaciones |
| `packages/postgres/test/integration/` | `postgres-integracion` | PostgreSQL real, contrato y recorridos del SDK |
| `packages/express/test/integration/` | `express-integracion` | Puente de Express contra las rutas Fetch, con PostgreSQL real |
| `packages/mysql/test/integration/` | `mysql-integracion` | MySQL con InnoDB real, contrato, concurrencia, rollback y reconexión |
| `packages/mongodb/test/integration/` | `mongodb-integracion` | MongoDB real en *replica set*, contrato, concurrencia, rollback y despliegue no apto |
| `packages/dynamodb/test/integration/` | `dynamodb-integracion` | DynamoDB Local, contrato con tabla propia y compartida, carreras, índice atrasado y paginación |
| `tools/pey-capture/test/integration/` | `pey-capture` | Recepción y almacenamiento de avisos cifrados |
| `tools/pey-capture/test/integration/` | `pey-capture-offline` | Campaña y redacción de avisos sin conexión |
| `test/repo/` | `repo-docker` | Aislamiento de Compose y recorrido en contenedores |
| `test/repo/` y `tools/tarball-smoke/test/` | `repo-ci-tarball` | Gate por SHA y pruebas de paquetes instalados |
| `packages/mcp/test/` | `mcp` | Diagnóstico local del servidor MCP |
| `apps/demo/test/unit/` | `demo-unit` | Dominio de la tienda de demostración, carrito y contraste |
| `apps/demo/test/types/` | `demo-tipos` | La foto del pedido contra el puerto del SDK |
| `apps/demo/test/integration/` | `demo-integracion` | Rutas, páginas, fronteras y build de la tienda |
| `apps/demo/test/postgres/` | `demo-postgres` | La tienda con PostgreSQL real: pedidos, pagos y varias instancias |
| `packages/checkout-react/test/unit/` | `checkout-unit` | El checkout del comprador en `jsdom`, contra el doble del contrato HTTP |
| `packages/checkout-react/test/types/` | `checkout-tipos` | Los estados del checkout contra los del SDK |
| `apps/demo/e2e/` | `chromium` (Playwright) | Catálogo, pedido, QR y push, respuestas de error, política de contenido y privacidad sobre la tienda compilada |

Cada batería de Vitest tiene una entrada en
[la configuración de proyectos](setup/vitest-projects.ts) y una fila en la
tabla de perfiles. Una prueba del repo comprueba que este índice coincida
con la configuración.

## Cómo se corre

| Orden | Para qué |
| --- | --- |
| `pnpm vitest run --project <batería> <archivo>` | Durante el trabajo: solo lo tocado |
| `pnpm test` | Todas las baterías de Vitest en una sola invocación |
| `pnpm -C apps/demo e2e` | Chromium contra la compilación de producción de la demo |
| `pnpm verify` | Lo mismo que el CI |

Las corridas usan **perfiles de ejecución**, con `ligero` por defecto: ver
[execution-profiles.md](execution-profiles.md). Una sola corrida a la vez en la
máquina.

Para ejecutar las pruebas de navegador, inicia el Postgres de pruebas y
descarga Chromium con `pnpm -C apps/demo exec playwright install chromium`.
En Linux instala también las dependencias del sistema con
`pnpm -C apps/demo exec playwright install --with-deps chromium`.
`pnpm verify` incluye la batería de navegador después de Vitest. Cada
corrida crea su base desechable en el Postgres de pruebas.

## Guías

- [testing-guidelines.md](testing-guidelines.md) - Cómo se escribe una prueba
- [testing-tools.md](testing-tools.md) - Herramientas y para qué sirve cada una
- [execution-profiles.md](execution-profiles.md) - Perfiles y workers
- [database-isolation.md](database-isolation.md) - Aislamiento de las bases de datos

## Requisitos para una prueba nueva

1. Vive en la batería de su dueño y la recoge su ejecutor. Una selección
   vacía explícita falla.
2. Se ve roja por su aserción antes de la implementación.
3. Su nombre describe el comportamiento, en inglés, sin identificadores de
   planes ni tareas.
4. Si vigila un control de seguridad, tiene su mutación registrada.
