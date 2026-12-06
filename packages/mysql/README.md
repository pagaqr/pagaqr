# @pagaqr/mysql

Adaptador de persistencia de PagaQR para MySQL con InnoDB. Implementa el
puerto atómico de persistencia de `pagaqr` sobre el pool de `mysql2` de la
propia tienda y trae la preparación de su esquema. Pasa la misma suite de
contrato que el resto de los motores. Las garantías del pago viven en llaves
únicas y candados de la base, no en la memoria del proceso (ver
[La persistencia](../../docs/architecture.md#la-persistencia)).

- **Responsable (ver `docs/development/carriles.md`):** carril B.

## Instalación

`pagaqr` y `mysql2` son dependencias *peer*: la tienda instala las suyas junto
al adaptador. La versión probada de `mysql2` es la del catálogo del
repositorio, 3.26.0. `mysql2` trae sus propios tipos.

```bash
pnpm add @pagaqr/mysql pagaqr mysql2
```

> **Todavía no está en npm.** Mientras se publica, empácalo desde un clon del
> repositorio con `pnpm --filter @pagaqr/mysql pack` e instala en tu tienda el
> `.tgz` que resulta, junto con `pagaqr` desde npm.

## Uso

### Prepara la base

Crea una cuenta de aplicación dedicada. Durante el despliegue, usa un pool de
la cuenta dueña del esquema para prepararlo y para conceder a la cuenta de
aplicación los permisos del adaptador. Prepara el esquema en un paso aparte,
antes de arrancar la aplicación; la aplicación nunca lo prepara.

```ts
import { grantApplicationAccount, migrate } from "@pagaqr/mysql";
import type { Pool } from "mysql2/promise";

export async function prepareDatabase(ownerPool: Pool, applicationAccount: string) {
  await migrate(ownerPool);
  await grantApplicationAccount(ownerPool, applicationAccount);
}
```

`migrate` crea las tablas en InnoDB, con `utf8mb4` y la colación binaria
`utf8mb4_0900_bin`. Es `NO PAD`: `utf8mb4_bin` ignora los espacios finales y
confundiría un identificador con el mismo seguido de un espacio. Un
candado con nombre del servidor evita que dos instancias preparen la misma
base a la vez. MySQL confirma cada sentencia de esquema por separado, así que
todas son idempotentes: si una preparación se interrumpe, la siguiente la
termina sin perder datos. `migrate` rechaza una sesión sin modo estricto
(`STRICT_TRANS_TABLES` o `STRICT_ALL_TABLES`), porque truncar un identificador
podría juntar dos pedidos en uno.

`grantApplicationAccount(pool, cuenta, host = "%")` concede permisos sobre las
tablas de la base a la que está conectado el pool. La cuenta debe existir.
Acepta un nombre de hasta 32 caracteres en minúsculas, dígitos y guion bajo,
y rechaza las cuentas del servidor como `root`.

| Datos | Permisos que concede |
| --- | --- |
| Intentos | Lectura, inserción y actualización de estado, id de cobro y cancelación |
| Órdenes de entrega | Lectura e inserción. Actualización de las marcas de concesión y acuse |
| Avisos, incidencias, resoluciones y confirmaciones | Lectura e inserción |
| Cronología del pedido | Lectura e inserción |
| Candados | Lectura, inserción y reescritura de la propia llave |
| Historial de preparación | Solo lectura |

La cuenta de aplicación no puede crear, alterar, vaciar ni borrar tablas, ni
cambiar un monto, un pedido o una transacción ya escritos.

### Monta el SDK con la cuenta de aplicación

Usa un pool de `mysql2/promise` conectado con la cuenta de aplicación y pásalo
a `createMysqlPersistence`. Las demás dependencias del SDK se componen igual
que con PostgreSQL ([composición de las dependencias](../pagaqr/README.md#composición)).

```ts
import { createMysqlPersistence } from "@pagaqr/mysql";
import { createPagaqr } from "pagaqr/app";
import type { CreatePagaqrDeps } from "pagaqr/app";
import type { Pool } from "mysql2/promise";

export async function createStoreCheckout(
  applicationPool: Pool,
  deps: Omit<CreatePagaqrDeps, "persistence">,
) {
  const persistence = createMysqlPersistence(applicationPool);
  return createPagaqr({ ...deps, persistence });
}
```

El adaptador no depende de las opciones del pool: lee montos y fechas como
texto, así que da igual `timezone`, `supportBigNumbers` o la zona de la sesión.

## Lo que garantiza

`@pagaqr/mysql` pasa la suite de contrato de
`@pagaqr/check/contracts/persistence` con la cuenta dueña y con la cuenta de
aplicación, y una batería propia del motor:

- **Confirmación única.** La confirmación vive en su propia tabla con
  `UNIQUE(order_id)` y `UNIQUE(transaction_id)`. La confirmación y su orden de
  entrega se escriben en la misma transacción. Si la entrega falla antes del
  commit, no queda nada, y un reintento confirma una sola vez.
- **Un intento activo por pedido.** Una columna generada vale el pedido solo
  mientras el intento está activo, y una llave única sobre ella impide un
  segundo intento. Antes de leer, la reserva y la confirmación toman la fila de candado del
  pedido en `pagaqr_locks`. La fila se crea con la operación, así que la
  exclusión cubre también el primer intento, cuando todavía no hay fila de
  intento que bloquear. Los límites de push y de tienda toman su propio
  candado después del pedido y siempre en el mismo orden.
- **Aislamiento fijo.** Cada operación corre en una transacción propia
  `READ COMMITTED`, en una sola conexión, sea cual sea el aislamiento
  predeterminado del servidor. Un *deadlock* de InnoDB revierte la transacción
  completa y el adaptador la repite desde el principio, hasta cinco veces.
  Cualquier otro error rechaza la promesa, y una conexión que no pudo
  revertir sale del pool.
- **Datos exactos.** Los montos son `BIGINT` hasta `Number.MAX_SAFE_INTEGER`
  centavos. Las fechas son `DATETIME(3)` en UTC, con la precisión de
  milisegundos del puerto. Los identificadores usan colación binaria:
  `ord-A` y `ord-a` son dos pedidos distintos.
- **Durabilidad.** Un intento emitido se vuelve a encontrar desde un pool
  nuevo después de un reinicio, y una conexión que se pierde a mitad de una
  operación no deja escrituras a medias.

Capacidades del puerto en este corte: todas las operaciones de
`PersistencePort`, incluida la cronología del pedido, más `editUnpaidOrder` y
la opción `readOrderSnapshot`. La edición toma el mismo candado del pedido que
la reserva y la confirmación, y ambas releen el pedido en esa transacción: una
reserva que se cruza con una edición se rechaza con `order_changed`, y una
confirmación queda como incidencia `stale_order_version`.

A diferencia de `@pagaqr/postgres`, este paquete todavía no trae almacenes
compartidos para las rutas HTTP (QR y celulares por sesión), recibos durables
ni consulta de confirmaciones recientes. Con varias instancias, usa esos
almacenes de otro motor o ejecuta una sola instancia.

Las filas de `pagaqr_locks` no guardan datos de la tienda: solo el hash
SHA-256 de cada llave. Crecen con los pedidos, teléfonos y transacciones
vistos.

## Pruebas

Las pruebas corren contra MySQL 9.7.4 real, con una base nueva por prueba. La
batería crea y borra cada base con la cuenta `root` del servicio de Compose,
que comparte la contraseña sintética de la URL. Desde la raíz del
repositorio:

```bash
docker compose --profile mysql up -d --wait mysql
docker compose --profile mysql port mysql 3306
PAGAQR_TEST_MYSQL_URL=mysql://pagaqr:pagaqr-test@127.0.0.1:<puerto>/pagaqr_test \
  TEST_PROFILE=ligero pnpm vitest run --project mysql-integracion
docker compose --profile mysql down --volumes
```

`docker compose` necesita `PAGAQR_STACK_PROJECT` con un nombre único para tu
worktree. La celda de la matriz, igual que en el CI:

```bash
TEST_PROFILE=ligero pnpm exec jiti tools/ci-contract.ts mysql
```

El humo del tarball instala el paquete empaquetado en un consumidor limpio y
compila contra sus tipos:

```bash
TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/mysql-package.test.ts
```
