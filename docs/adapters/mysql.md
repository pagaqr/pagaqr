# Adaptador de MySQL

> Ficha de `@pagaqr/mysql`: driver, preparación, cuenta, comandos,
> capacidades y evidencia. El detalle de uso vive en el
> [README del paquete](../../packages/mysql/README.md).
>
> **Última actualización:** 2026-12-04

---

## Resumen

| Campo | Valor |
| --- | --- |
| Driver | `mysql2` (peer), versión probada 3.26.0 del catálogo (`pnpm-workspace.yaml`) |
| Motor probado | MySQL 9.7.4 con InnoDB (`mysql:9.7.4`, `compose.yaml`) |
| Batería | `mysql-integracion` (`packages/mysql/test/integration/`) |
| Contrato | Suite común de `@pagaqr/check/contracts/persistence` con dos fábricas: cuenta dueña y cuenta de aplicación |

## Preparación y cuenta

- `migrate(pool)` crea el esquema con la cuenta dueña, en un paso aparte del
  arranque. Rechaza sesiones sin modo estricto.
- `grantApplicationAccount(pool, cuenta)` concede a la cuenta de aplicación
  solo los permisos que usa el adaptador. La cuenta no puede crear, alterar
  ni borrar tablas.
- Detalle y tabla de permisos: [README del paquete](../../packages/mysql/README.md#prepara-la-base).

## Comandos

| Orden | Para qué |
| --- | --- |
| `TEST_PROFILE=ligero pnpm vitest run --project mysql-integracion` | Batería del motor, con `PAGAQR_TEST_MYSQL_URL` apuntando al servicio de Compose |
| `TEST_PROFILE=ligero pnpm exec jiti tools/ci-contract.ts mysql` | Celda de la matriz, igual que en el CI, con Node de la matriz |
| `TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/mysql-package.test.ts` | Tarball instalado en un consumidor limpio |

## Capacidades efectivas del puerto

- Todas las operaciones de `PersistencePort`, incluida la cronología del
  pedido.
- `editUnpaidOrder` y la opción `readOrderSnapshot`: la edición toma el mismo
  candado del pedido que la reserva y la confirmación, y ambas releen el
  pedido en esa transacción. Una reserva que se cruza con una edición se
  rechaza con `order_changed`, y una confirmación queda como incidencia
  `stale_order_version`.
- Sin almacenes compartidos para las rutas HTTP. Con varias instancias, esos
  almacenes vienen de otro motor o se corre una sola instancia.
- Sin recibos durables ni consulta de confirmaciones recientes.

## Evidencia

| Entorno | Estado |
| --- | --- |
| Node 26.14.0, macOS (local) | Celda `mysql` verde: 84 de 84 casos del contrato, la suite completa por cada fábrica |
| Node 24.18.0, Linux | Celda `pagaqr-ci-contract-mysql-node-24.18.0` verde: 90 de 90 casos del contrato ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
| Node 26.14.0, Linux | Celda `pagaqr-ci-contract-mysql-node-26.14.0` verde: 90 de 90 casos del contrato ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
