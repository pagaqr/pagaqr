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

## Uso

| Función | Qué hace |
| --- | --- |
| `migrate(pool)` | Aplica en orden, una vez cada una, las migraciones de `migrations/`. Cada fichero corre en su transacción, y un candado de sesión impide que dos instancias migren a la vez. Una migración que falla no deja nada aplicado |
| `grantApplicationRole(pool, role)` | Concede al rol con que conecta la aplicación solo lo que el adaptador usa |
| `createPostgresPersistence(pool)` | Devuelve el `PersistencePort` de `pagaqr` sobre ese pool |

**Dos roles.** Las migraciones corren con el dueño de las tablas. La aplicación
conecta con otro rol, al que `grantApplicationRole` deja la historia (avisos,
incidencias y confirmaciones) como solo inserción, y la actualización limitada a
las columnas del ciclo de vida.

El nombre del rol tiene que ser un identificador en minúsculas propio:
`public`, `current_user` y las demás palabras que `GRANT` interpreta como
«todos» o «quien llama» se rechazan.

**Una conexión perdida** a mitad de una operación no tumba el proceso: la
operación rechaza con su error, y el cliente roto sale del pool.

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
