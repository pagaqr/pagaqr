# Adaptador de DynamoDB

> Ficha de `@pagaqr/dynamodb`: cliente, preparación, comandos, capacidades y
> evidencia. El detalle de uso vive en el
> [README del paquete](../../packages/dynamodb/README.md).
>
> **Última actualización:** 2026-12-04

---

## Resumen

| Campo | Valor |
| --- | --- |
| Cliente | `@aws-sdk/client-dynamodb` (peer), versión probada 3.1183.0 del catálogo (`pnpm-workspace.yaml`) |
| Motor probado | DynamoDB Local 3.3.2 (`amazon/dynamodb-local:3.3.2`, `compose.yaml`), con cuenta y credenciales sintéticas |
| Batería | `dynamodb-integracion` (`packages/dynamodb/test/integration/`) |
| Contrato | Suite común de `@pagaqr/check/contracts/persistence` con dos fábricas: tabla propia por prueba, y tabla compartida con prefijo de llaves propio y páginas de dos ítems |

## Preparación

- `createTable(client, nombre)` crea la tabla, su índice `gsi1` y el TTL, en un
  paso aparte del arranque. Es idempotente.
- `createDynamoPersistence({ client, tableName, keyPrefix?, pageSize? })` monta
  el puerto. Con `keyPrefix`, varias tiendas comparten una tabla sin leerse.
- Detalle y modelo de garantías: [README del paquete](../../packages/dynamodb/README.md#cómo-guarda-las-garantías).

## Comandos

| Orden | Para qué |
| --- | --- |
| `TEST_PROFILE=ligero pnpm vitest run --project dynamodb-integracion` | Batería del motor, con `PAGAQR_TEST_DYNAMODB_ENDPOINT` apuntando al servicio de Compose |
| `TEST_PROFILE=ligero pnpm exec jiti tools/ci-contract.ts dynamodb` | Celda de la matriz, igual que en el CI, con Node de la matriz |
| `TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/dynamodb-package.test.ts` | Tarball instalado en un consumidor limpio |

## Capacidades efectivas del puerto

- Todas las operaciones de `PersistencePort`, incluida la cronología del
  pedido.
- Sin almacenes compartidos para las rutas HTTP, sin `editUnpaidOrder` y sin
  `readOrderSnapshot`. Con varias instancias, esos almacenes vienen de otro
  motor o se corre una sola instancia.

## Límites conocidos

- DynamoDB Local no reproduce el retraso real de un índice secundario ni los
  límites de capacidad de la nube. El índice atrasado se prueba congelando las
  respuestas del índice en el cliente; los reintentos ante resultado incierto
  no tienen prueba contra fallas de red reales.
- Los intentos cancelados o vencidos siguen en el índice de conciliación y se
  descartan al releerlos. Con mucho historial, ese listado crece.
- La hora de `charge_issued`, `charge_uncertain` y `charge_failed` en la
  cronología es la del proceso, porque el puerto no la recibe.

## Evidencia

| Entorno | Estado |
| --- | --- |
| Node 26.14.0, macOS (local) | Celda `dynamodb` verde: 84 de 84 casos del contrato, la suite completa por cada fábrica; batería propia 8 de 8 y tarball 3 de 3 |
| Node 24.18.0, Linux | Celda `pagaqr-ci-contract-dynamodb-node-24.18.0` verde: 90 de 90 casos del contrato ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
| Node 26.14.0, Linux | Celda `pagaqr-ci-contract-dynamodb-node-26.14.0` verde: 90 de 90 casos del contrato ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
