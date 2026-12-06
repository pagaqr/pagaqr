# @pagaqr/mongodb

Adaptador de persistencia de PagaQR para MongoDB con *replica set*.
Implementa el puerto atómico de persistencia de `pagaqr` sobre una base del
`MongoClient` de la propia tienda y trae la preparación de sus colecciones.
Pasa la misma suite de contrato que el resto de los motores. Las garantías del
pago viven en índices únicos y en documentos de candado escritos dentro de
transacciones, no en la memoria del proceso (ver
[La persistencia](../../docs/architecture.md#la-persistencia)).

- **Responsable (ver `docs/development/carriles.md`):** carril B.

## Instalación

`pagaqr` y `mongodb` son dependencias *peer*: la tienda instala las suyas
junto al adaptador. La versión probada de `mongodb` es la del catálogo del
repositorio, 7.9.1. El driver trae sus propios tipos.

```bash
pnpm add @pagaqr/mongodb pagaqr mongodb
```

> **Todavía no está en npm.** Mientras se publica, empácalo desde un clon del
> repositorio con `pnpm --filter @pagaqr/mongodb pack` e instala en tu tienda el
> `.tgz` que resulta, junto con `pagaqr` desde npm.

## Requisitos del despliegue

El adaptador necesita transacciones de varios documentos: un *replica set*
(aunque sea de un solo miembro) o un clúster con `mongos`, y un primario
escribible. Un servidor *standalone* no las tiene.

- `migrate` pregunta al servidor con `hello` antes de preparar nada y rechaza
  un *standalone* con un mensaje que dice que hace falta un *replica set*.
- Si ningún primario responde, `migrate` y cada operación del adaptador fallan
  con un mensaje que dice que no hay primario escribible, en lugar del error
  de selección de servidor del driver.
- `checkDeployment(db)` hace la misma revisión para usarla al arrancar.

## Uso

### Prepara la base

Crea un usuario de aplicación en la base de la tienda, sin roles. Durante el
despliegue, usa un cliente del usuario dueño para preparar las colecciones y
para conceder al usuario de aplicación los permisos del adaptador. Prepara la
base en un paso aparte, antes de arrancar la aplicación; la aplicación nunca
la prepara.

```ts
import { grantApplicationAccount, migrate } from "@pagaqr/mongodb";
import type { Db } from "mongodb";

export async function prepareDatabase(ownerDb: Db, applicationUser: string) {
  await migrate(ownerDb);
  await grantApplicationAccount(ownerDb, applicationUser);
}
```

`migrate` crea las colecciones y sus índices, entre ellos los únicos que
sostienen las garantías. Cada paso es idempotente: dos instancias que preparan
a la vez, o una preparación interrumpida, terminan en el mismo esquema sin
perder datos. Ninguna colección tiene índice TTL: los vencimientos se deciden
con el reloj que la tienda pasa al puerto, y el historial nunca se borra solo.

`grantApplicationAccount(db, usuario)` crea o actualiza en esa base el rol
`pagaqr_application` y se lo concede al usuario, que debe existir en la misma
base. Acepta un nombre de hasta 64 caracteres en minúsculas, dígitos y guion
bajo, y rechaza `root` y `admin`.

| Datos | Acciones del rol |
| --- | --- |
| Intentos y órdenes de entrega | `find`, `insert` y `update` |
| Avisos, confirmaciones, incidencias, resoluciones y cronología | `find` e `insert` |
| Contadores y candados | `find`, `insert` y `update` |
| Historial de preparación | Solo `find` |

El usuario de aplicación no puede crear, indexar, modificar ni borrar
colecciones, ni borrar documentos de ninguna colección, ni reescribir una
confirmación, una incidencia o la cronología. MongoDB no limita `update` por
campo, así que en intentos y órdenes de entrega la acotación es por colección.

### Monta el SDK con el usuario de aplicación

Usa la base de un `MongoClient` conectado con el usuario de aplicación y
pásala a `createMongoPersistence`. Las demás dependencias del SDK se componen
igual que con PostgreSQL ([composición de las dependencias](../pagaqr/README.md#composición)).

```ts
import { createMongoPersistence } from "@pagaqr/mongodb";
import { createPagaqr } from "pagaqr/app";
import type { CreatePagaqrDeps } from "pagaqr/app";
import type { Db } from "mongodb";

export function createStoreCheckout(applicationDb: Db, deps: Omit<CreatePagaqrDeps, "persistence">) {
  const persistence = createMongoPersistence(applicationDb);
  return createPagaqr({ ...deps, persistence });
}
```

Cada transacción fija sus propias opciones (lectura `snapshot`, escritura
`majority` y preferencia `primary`), así que no dependen de las del cliente.

## Lo que garantiza

`@pagaqr/mongodb` pasa la suite de contrato de
`@pagaqr/check/contracts/persistence` con el usuario dueño y con el de
aplicación, y una batería propia del motor:

- **Confirmación única.** La confirmación de un pedido usa el pedido como
  `_id` y tiene un índice único por transacción. La confirmación y su orden de
  entrega se escriben en la misma transacción de la sesión. Si algo falla
  antes del commit no queda nada, y un reintento confirma una sola vez.
- **Un intento activo por pedido.** El campo `activeOrderId` existe solo
  mientras el intento está activo, y un índice único parcial sobre él impide
  un segundo intento.
- **Turnos por candado.** La reserva y la confirmación escriben primero el
  documento de candado de su pedido en `pagaqr_locks`; los límites de push y
  de tienda, y la transacción del pago, tienen el suyo, siempre en el mismo
  orden. Dos transacciones que escriben el mismo documento chocan, y la que
  pierde empieza de nuevo cuando la otra termina. El documento se crea con la
  operación, así que el turno cubre también el primer intento de un pedido.
- **Sin escrituras a medias.** En MongoDB una llave duplicada aborta la
  transacción completa. Por eso el adaptador revisa cada llave antes de
  escribirla, bajo sus candados, y si otra transacción la confirmó en medio,
  repite la operación desde el principio, hasta cinco veces. Los choques de
  escritura los repite el driver.
- **Datos exactos.** Los montos se guardan como números hasta
  `Number.MAX_SAFE_INTEGER` centavos y las fechas como `Date` de BSON, con la
  precisión de milisegundos del puerto. Los identificadores distinguen
  mayúsculas: `ord-A` y `ord-a` son dos pedidos distintos.

Capacidades del puerto en este corte: todas las operaciones de
`PersistencePort`, incluida la cronología del pedido. A diferencia de
`@pagaqr/postgres`, este paquete todavía no trae almacenes compartidos para
las rutas HTTP (QR y celulares por sesión), `editUnpaidOrder` ni la opción
`readOrderSnapshot`. Con varias instancias, usa esos almacenes de otro motor
o ejecuta una sola instancia.

Los documentos de `pagaqr_locks` no guardan datos de la tienda: solo el hash
SHA-256 de cada llave. Crecen con los pedidos, teléfonos y transacciones
vistos.

## Pruebas

Las pruebas corren contra MongoDB 9.0.8 real, en el *replica set* `rs0` de un
solo miembro del servicio de Compose, con una base nueva por prueba. La
batería crea y borra cada base, y sus usuarios y roles, con el usuario
administrador del servicio. Desde la raíz del repositorio:

```bash
docker compose --profile mongodb up -d --wait mongo
docker compose --profile mongodb port mongo 27017
PAGAQR_TEST_MONGODB_URL='mongodb://pagaqr:pagaqr-test@127.0.0.1:<puerto>/pagaqr_test?authSource=admin&directConnection=true&replicaSet=rs0' \
  TEST_PROFILE=ligero pnpm vitest run --project mongodb-integracion
docker compose --profile mongodb down --volumes
```

`docker compose` necesita `PAGAQR_STACK_PROJECT` con un nombre único para tu
worktree. La celda de la matriz, igual que en el CI:

```bash
TEST_PROFILE=ligero pnpm exec jiti tools/ci-contract.ts mongodb
```

El humo del tarball instala el paquete empaquetado en un consumidor limpio y
compila contra sus tipos:

```bash
TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/mongodb-package.test.ts
```
