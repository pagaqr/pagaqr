# @pagaqr/postgres

Adaptador de persistencia de PagaQR para PostgreSQL. Implementa el puerto
atómico de persistencia de `pagaqr` sobre el pool de `pg` de la propia tienda y
trae sus migraciones. Las garantías del pago viven en restricciones de la base,
no en la memoria del proceso (ver
[La persistencia](../../docs/architecture.md#la-persistencia)).

- **Responsable (ver `docs/development/carriles.md`):** carril A.

## Instalación

`pagaqr` y `pg` son dependencias *peer*: la tienda instala las suyas junto al
adaptador.

```bash
pnpm add @pagaqr/postgres pagaqr pg
```

En TypeScript, instala también `@types/pg` como dependencia de desarrollo.

## Uso

### Prepara la base

Crea un rol de aplicación dedicado con permiso de conexión. Durante el
despliegue, usa un pool del dueño de las tablas para aplicar las migraciones
y conceder al rol los permisos del adaptador.

```ts
import { createPostgresPersistence, grantApplicationRole, migrate } from "@pagaqr/postgres";
import { createPagaqr } from "pagaqr/app";
import type { CreatePagaqrDeps } from "pagaqr/app";
import type { Pool } from "pg";

export async function prepareDatabase(ownerPool: Pool, applicationRole: string) {
  await migrate(ownerPool);
  await grantApplicationRole(ownerPool, applicationRole);
}
```

`migrate` aplica los archivos en orden y una sola vez. Cada archivo corre en
su propia transacción y un candado de sesión evita que dos instancias migren
a la vez. Si un archivo falla, se revierte su transacción.

`grantApplicationRole` acepta un nombre de hasta 63 caracteres que empieza
con letra minúscula o guion bajo. Después admite también dígitos. Rechaza
nombres reservados como `public` y `current_user`.

| Datos | Permisos que concede |
| --- | --- |
| Intentos | Lectura, inserción y actualización de estado, id de cobro y cancelación |
| Contadores y órdenes de entrega | Lectura e inserción. Actualización de los conteos y de las marcas de concesión y acuse |
| Avisos, incidencias y confirmaciones | Lectura e inserción. Uso y lectura de la secuencia de incidencias |
| Historial de migraciones | Solo lectura |

### Monta el SDK con el rol de aplicación

Usa un pool de `pg` conectado con el rol de aplicación. Pasa las demás
dependencias del SDK desde el servidor de la tienda. [Composición de las dependencias](../pagaqr/README.md#composición).

```ts
export async function createStoreCheckout(
  applicationPool: Pool,
  deps: Omit<CreatePagaqrDeps, "persistence">,
) {
  const persistence = createPostgresPersistence(applicationPool);
  return createPagaqr({ ...deps, persistence });
}
```

La tienda espera `createStoreCheckout` antes de montar las rutas. Conserva
su pool durante la vida del servidor. Si se pierde una conexión a mitad de una
operación, la promesa rechaza con el error y el cliente roto sale del pool.

## Lo que garantiza

`@pagaqr/postgres` pasa la suite de contrato de persistencia de
`@pagaqr/check/contracts/persistence` con el dueño y con el rol de aplicación.
Además se prueba con conexiones reales intercaladas: un pedido se confirma una
sola vez, un pedido pagado no abre otro intento y una falla revierte la
transacción completa.

## Pruebas

Las pruebas corren contra un PostgreSQL 19.0 real, con una base por
prueba (ver [test/database-isolation.md](../../test/database-isolation.md)).
Desde la raíz del repositorio:

```bash
docker compose -f test/compose.postgres.yaml up -d --wait
pnpm vitest run --project postgres-integracion
```
