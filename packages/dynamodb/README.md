# @pagaqr/dynamodb

Adaptador de persistencia de PagaQR para DynamoDB. Implementa el puerto
atómico de persistencia de `pagaqr` sobre el cliente de DynamoDB de la propia
tienda y trae la creación de su tabla. Pasa la misma suite de contrato que el
resto de los motores. Las garantías del pago viven en escrituras condicionadas
y transacciones de la tabla, no en la memoria del proceso (ver
[La persistencia](../../docs/architecture.md#la-persistencia)).

- **Responsable (ver `docs/development/carriles.md`):** carril B.

## Instalación

`pagaqr` y `@aws-sdk/client-dynamodb` son dependencias *peer*: la tienda
instala las suyas junto al adaptador. La versión probada del cliente es la del
catálogo del repositorio, 3.1183.0.

```bash
pnpm add @pagaqr/dynamodb pagaqr @aws-sdk/client-dynamodb
```

> **Todavía no está en npm.** Mientras se publica, empácalo desde un clon del
> repositorio con `pnpm --filter @pagaqr/dynamodb pack` e instala en tu tienda el
> `.tgz` que resulta, junto con `pagaqr` desde npm.

## Uso

### Prepara la tabla

Crea la tabla en un paso aparte, antes de arrancar la aplicación, con la
identidad dueña de la infraestructura. La aplicación nunca la crea.

```ts
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { createTable } from "@pagaqr/dynamodb";

await createTable(new DynamoDBClient({}), "pagaqr");
```

`createTable` crea la tabla con capacidad bajo demanda, llave `pk`/`sk` y un
índice secundario `gsi1` que solo proyecta llaves. Espera a que la tabla y el
índice estén activos y habilita el TTL sobre el atributo `expiresAtEpoch`. Si
la tabla ya existe, la deja como está, así que correrlo dos veces es seguro.

### Monta el SDK

Pasa el cliente de la aplicación y el nombre de la tabla a
`createDynamoPersistence`. Las demás dependencias del SDK se componen igual que
con PostgreSQL ([composición de las dependencias](../pagaqr/README.md#composición)).

```ts
import type { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { createDynamoPersistence } from "@pagaqr/dynamodb";
import { createPagaqr } from "pagaqr/app";
import type { CreatePagaqrDeps } from "pagaqr/app";

export function createStoreCheckout(client: DynamoDBClient, deps: Omit<CreatePagaqrDeps, "persistence">) {
  return createPagaqr({
    ...deps,
    persistence: createDynamoPersistence({ client, tableName: "pagaqr" }),
  });
}
```

| Opción | Para qué |
| --- | --- |
| `client` | El `DynamoDBClient` de la tienda, con su región y credenciales |
| `tableName` | La tabla que preparó `createTable` |
| `keyPrefix` | Prefijo de todas las llaves, para que varias tiendas o ambientes compartan una tabla sin leerse entre sí. Vacío por defecto |
| `pageSize` | Cuántos ítems pide cada página de una lectura. Por defecto, el límite de página de DynamoDB |

La identidad de la aplicación necesita `GetItem`, `Query`, `UpdateItem` (solo
el contador de incidencias) y `TransactWriteItems` sobre la tabla y su índice.
No necesita crear, modificar ni borrar tablas.

## Cómo guarda las garantías

- **Un intento activo por pedido.** Cada pedido tiene un ítem cabecera con su
  revisión. Toda escritura que toca el pedido reescribe la cabecera con la
  condición de que siga en la revisión que leyó. Es la llave de exclusión: de
  dos instancias que reservan a la vez, solo una confirma.
- **Una transacción por operación.** Cada operación escribe todo su efecto en
  un solo `TransactWriteItems`, con una acción por ítem y muy por debajo del
  límite de 100 acciones: el aviso consumido, el intento, la confirmación, la
  orden de entrega y la cronología, o nada.
- **Unicidad por llave.** El id de aviso, la transacción confirmada, la
  incidencia de cada transacción y el id de cobro tienen su propio ítem, escrito
  solo si no existe.
- **Lecturas consistentes en la llave autoritativa.** Las decisiones leen con
  `ConsistentRead`. El índice secundario solo propone candidatos: cada uno se
  vuelve a leer en su propio ítem antes de usarse, así que un índice atrasado
  no entrega una incidencia resuelta ni una orden ya acusada.
- **Vencimientos por el reloj del puerto.** Un intento vence y una ventana de
  límite se cuenta con la hora que recibe el puerto. El TTL de DynamoDB solo
  limpia ventanas viejas; ninguna decisión depende de que haya borrado algo.
- **Paginación completa.** Toda lectura sigue sus páginas hasta el final.
- **Reintento acotado.** Una transacción que perdió una carrera se descarta y
  se vuelve a construir desde lecturas frescas, hasta 30 veces. Una de resultado
  incierto se reenvía con el mismo `ClientRequestToken`, que DynamoDB aplica una
  sola vez, hasta 4 veces.

## Pruebas

La batería `dynamodb-integracion` corre contra DynamoDB Local con cuenta y
credenciales sintéticas. `PAGAQR_TEST_DYNAMODB_ENDPOINT` debe apuntar a un
servidor local; cualquier otro destino se rechaza antes de firmar una petición.

```bash
docker compose --profile dynamodb up -d --wait dynamodb-ready
PAGAQR_TEST_DYNAMODB_ENDPOINT=http://127.0.0.1:$(docker compose --profile dynamodb port dynamodb 8000 | cut -d: -f2) \
  pnpm vitest run --project dynamodb-integracion
docker compose --profile dynamodb down --volumes
```
