# Tienda Express

> Tienda mínima que cobra con CoDi usando `pagaqr` sobre Express, con MySQL,
> MongoDB o DynamoDB. Es el punto de partida de la
> [receta de Express](../../docs/inicio-rapido.md#express-con-mysql-mongodb-o-dynamodb).
>
> **Última actualización:** 2026-12-05

---

## Qué trae

| Pieza | Dónde |
| --- | --- |
| Rutas de cobro, estado, QR y aviso de pey | `src/server.ts`, montadas con `@pagaqr/express` antes de cualquier parser |
| Conciliación programada | `GET /api/pagaqr/cron`, con `Authorization: Bearer` y el `CRON_SECRET` |
| Pedidos de la tienda | `src/orders.ts`: precios en el servidor y cada pedido ligado a la sesión del comprador |
| Un archivo por motor | `src/engines/`: la persistencia del SDK y los pedidos de la tienda en MySQL, MongoDB o DynamoDB |
| Preparación de la base | `src/prepare.ts`, con la cuenta dueña y en un paso aparte |
| Simulador de pey para probar en local | `dev/pey-simulador.mjs` |

La tienda no tiene páginas: expone la API que una interfaz propia consume. Por
eso se verifica con `verificar-despliegue.mjs --api`.

## Variables

Las mismas que la demo de Next, descritas en la
[referencia de entorno](../../docs/env-reference.md). El motor lo decide
`DATABASE_URL`, en forma `mysql://` o `mongodb://`, o `DYNAMODB_TABLE` para
DynamoDB, que toma región, credenciales y *endpoint* de las variables
estándar de AWS. Fuera de `127.0.0.1` la conexión a MySQL exige TLS que
verifique al servidor.

La preparación lee `PAGAQR_MIGRATOR_DATABASE_URL` (cuenta dueña),
`PAGAQR_APPLICATION_ACCOUNT` y, para crear la cuenta de aplicación si no
existe, `PAGAQR_APP_PASSWORD`. Con DynamoDB crea las dos tablas, la del SDK y
la de pedidos, con las credenciales del despliegue.
