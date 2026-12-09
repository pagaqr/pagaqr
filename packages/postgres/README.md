# @pagaqr/postgres

Adaptador de persistencia de PagaQR para PostgreSQL. Implementa el puerto
atómico de persistencia de `pagaqr` sobre el pool de `pg` de la propia tienda y
trae sus migraciones. Las garantías del pago viven en restricciones de la base,
no en la memoria del proceso (ver
[La persistencia](../../docs/architecture.md#la-persistencia)).

- **Responsable (ver `docs/development/carriles.md`):** carril A.

## Instalación

La tienda instala `pagaqr`, `@pagaqr/postgres` y `pg` desde npm, con el SDK
y el adaptador en la misma versión. [Instalación](../../README.md#a-mano).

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
| Órdenes de entrega | Lectura e inserción. Actualización de las marcas de concesión y acuse |
| Avisos, incidencias y confirmaciones | Lectura e inserción. Uso y lectura de la secuencia de incidencias |
| Cronología del pedido | Lectura e inserción |
| Historial de migraciones | Solo lectura |

### Monta el SDK con el rol de aplicación

Usa un pool de `pg` conectado con el rol de aplicación. Pasa las demás
dependencias del SDK desde el servidor de la tienda. Usa la misma cuenta
bancaria en `config`, en `store` y en la pasarela.
[Composición de las dependencias](../pagaqr/README.md#composición).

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

Acota también la espera del cliente con `query_timeout` en el pool, además de
`connectionTimeoutMillis` y `statement_timeout`. `statement_timeout` lo aplica
el servidor, y una base que deja de responder en una conexión ya abierta nunca
lo hace cumplir: sin `query_timeout`, la consulta espera mientras dure la falla.
Con él, rechaza; `pg` descarta ese cliente e ignora la respuesta tardía. La
tienda de referencia usa 15 s, por encima de sus 10 s de `statement_timeout`.

### Varias instancias o *serverless*

Las rutas HTTP guardan entre solicitudes la imagen del QR de cada pedido y los
celulares vistos por sesión. En memoria, cada instancia ve solo lo suyo. Con
varias instancias, o en *serverless*, pasa a `createFetchRoutes` los almacenes
compartidos de este paquete:

- `createPostgresQrStore(pool)`: el QR de cada pedido, servido por cualquier
  instancia hasta que vence;
- `createPostgresPhoneCounter(pool, secreto)`: los celulares de cada sesión en la
  última hora. Solo guarda claves derivadas con el secreto, que debe ser el mismo
  en todas las instancias y medir al menos 32 caracteres.

Sus tablas las crea la migración `006_shared_route_stores.sql`, y
`grantApplicationRole` da al rol de aplicación lo que necesita sobre ellas.

### Las incidencias

La migración `007_incident_worklist.sql` guarda la resolución de cada incidencia en
su propia tabla, de solo inserción, para que la historia de incidencias no se
reescriba nunca. Un índice único impide que la misma transacción se vuelva dos
incidencias.

### La cronología del pedido

La migración `008_order_timeline.sql` agrega el rastro de solo inserción.
Aplica la migración como dueño y vuelve a ejecutar `grantApplicationRole`
antes de arrancar la versión nueva con el rol de aplicación. El rastro
empieza con las transiciones nuevas. El puerto
`persistence.getOrderTimeline(orderId)` devuelve entradas en orden de
inserción y una lista vacía para un pedido desconocido.

Para cancelar y trazar intentos obsoletos en la misma edición del pedido,
pasa el nuevo `{ version, cancelled }` como cuarto argumento a
`editUnpaidOrder`. El callback guarda esa versión en el mismo cliente y
devuelve si la edición se aplicó. La tienda de demo usa este montaje.

## Conexiones desplegadas

Usa TLS con validación del certificado y del nombre del servidor para la
conexión de la aplicación. Configura el pool con un certificado confiable
y conserva activa esa validación. Usa el rol de aplicación para las
peticiones y el dueño para preparar el esquema o ejecutar mantenimiento.

En la demo de Vercel, la conexión directa del rol de aplicación usa
`sslmode=verify-full`, incluso si pey opera con una cuenta de prueba.
El arranque rechaza una URL que no verifica el certificado
(`apps/demo/src/store/database-profile.ts:40`).
[Configuración de la demo](../../docs/runbooks/desplegar-la-demo.md).

## Lo que garantiza

`@pagaqr/postgres` pasa la suite de contrato de persistencia de
`@pagaqr/check/contracts/persistence` con el dueño y con el rol de aplicación.
Además se prueba con conexiones reales intercaladas. Un pedido se confirma una
sola vez, un pedido pagado no abre otro intento y una falla revierte la
transacción completa. El adaptador abre todas sus transacciones de
persistencia con `READ COMMITTED`, cualquiera que sea el aislamiento
predeterminado de la base. Después de esperar un candado, la consulta puede
ver los cambios que confirmó la transacción anterior.

Para garantizar la versión del pedido durante la reserva y la confirmación,
una tienda que edita pedidos debe guardarlos en la misma base, pasar
`readOrderSnapshot` a `createPostgresPersistence` y ejecutar sus cambios con
`editUnpaidOrder`. El lector consulta la foto vigente mediante el cliente
que recibe del adaptador, dentro del candado por pedido. La tienda conserva su
comparación de versión dentro del callback de SQL. El helper devuelve
`false` si el pedido ya está confirmado. Así un pago de una versión
anterior queda como incidencia y un pedido confirmado conserva su foto.
Las llamadas a la pasarela se hacen fuera de estas transacciones.

El conciliador busca también reservas sin emisión registrada a partir de
los 60 segundos. Con evidencia autenticada por referencia, Postgres
asocia el identificador del cobro y confirma dentro de la misma
transacción. Si el intento fue sustituido, el pago de la versión anterior
se registra como incidencia, incluso si faltaba el identificador del cobro.
El conciliador busca esos intentos hasta el vencimiento más la gracia.
Una reserva sin coincidencia se retira después de ese plazo cuando el listado
cubre toda su vida. Para las reservas que siguen pendientes, el selector
conserva una gracia adicional en la que el conciliador puede hacer el retiro.

El puerto de persistencia recibe `acknowledgeFulfillment({ orderId, now })`.
Guarda `now` en el primer acuse de la entrega y conserva ese instante en
llamadas repetidas. Cuando la tienda llama a `sdk.acknowledgeFulfilled(orderId)`,
el SDK obtiene `now` del reloj inyectado.

Para los límites de push y tienda, la reserva cuenta los intentos en ventanas
deslizantes usando índices sobre `created_at` y la clave de teléfono. La
migración de ventana deslizante retira las tablas de contadores. Al actualizar
una base existente, detén las instancias anteriores y aplica las migraciones
con el dueño antes de arrancar la aplicación actualizada.

## Pruebas

Las pruebas corren contra un PostgreSQL 19.0 real, con una base por
prueba (ver [test/database-isolation.md](../../test/database-isolation.md)).
Desde la raíz del repositorio:

```bash
docker compose -f test/compose.postgres.yaml up -d --wait
pnpm vitest run --project postgres-integracion
```
