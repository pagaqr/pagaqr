# Adaptador de MongoDB

> Ficha de `@pagaqr/mongodb`: driver, preparación, cuenta, comandos,
> capacidades y evidencia. El detalle de uso vive en el
> [README del paquete](../../packages/mongodb/README.md).
>
> **Última actualización:** 2026-12-04

---

## Resumen

| Campo | Valor |
| --- | --- |
| Driver | `mongodb` (peer), versión probada 7.9.1 del catálogo (`pnpm-workspace.yaml`) |
| Motor probado | MongoDB 9.0.8 en el *replica set* `rs0` de un miembro (`mongo:9.0.8`, `compose.yaml`) |
| Batería | `mongodb-integracion` (`packages/mongodb/test/integration/`) |
| Contrato | Suite común de `@pagaqr/check/contracts/persistence` con dos fábricas: usuario dueño y usuario de aplicación |

## Preparación y cuenta

- El despliegue debe tener transacciones: un *replica set* (o `mongos`) con
  primario escribible. `migrate` y `checkDeployment` rechazan un
  *standalone* o la falta de primario con un mensaje claro, y cada operación
  traduce un primario inalcanzable al mismo mensaje.
- `migrate(db)` crea las colecciones y sus índices únicos con el usuario
  dueño, en un paso aparte del arranque. No crea índices TTL: los vencimientos
  usan el reloj que la tienda pasa al puerto.
- `grantApplicationAccount(db, usuario)` concede al usuario de aplicación, por
  un rol de la base, solo las acciones que usa el adaptador. El usuario no
  puede crear, indexar ni borrar colecciones, ni borrar o reescribir el
  historial.
- Detalle y tabla de permisos: [README del paquete](../../packages/mongodb/README.md#prepara-la-base).

## Comandos

| Orden | Para qué |
| --- | --- |
| `TEST_PROFILE=ligero pnpm vitest run --project mongodb-integracion` | Batería del motor, con `PAGAQR_TEST_MONGODB_URL` apuntando al servicio de Compose |
| `TEST_PROFILE=ligero pnpm exec jiti tools/ci-contract.ts mongodb` | Celda de la matriz, igual que en el CI, con Node de la matriz |
| `TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/mongodb-package.test.ts` | Tarball instalado en un consumidor limpio |

## Capacidades efectivas del puerto

- Todas las operaciones de `PersistencePort`, incluida la cronología del
  pedido.
- Sin almacenes compartidos para las rutas HTTP, sin `editUnpaidOrder` y sin
  `readOrderSnapshot`. Con varias instancias, esos almacenes vienen de otro
  motor o se corre una sola instancia.

## Evidencia

| Entorno | Estado |
| --- | --- |
| Node 26.14.0, macOS (local) | Celda `mongodb` verde: 84 de 84 casos del contrato, la suite completa por cada fábrica |
| Node 24.18.0, Linux | Celda `pagaqr-ci-contract-mongodb-node-24.18.0` verde: 90 de 90 casos del contrato ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
| Node 26.14.0, Linux | Celda `pagaqr-ci-contract-mongodb-node-26.14.0` verde: 90 de 90 casos del contrato ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
