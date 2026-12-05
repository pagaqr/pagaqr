# Tienda Express con MySQL

> Tienda mínima que cobra con CoDi usando `pagaqr` sobre Express y MySQL. Es el
> punto de partida de la [receta de Express](../../docs/inicio-rapido.md#express-con-mysql).
>
> **Última actualización:** 2026-12-05

---

## Qué trae

| Pieza | Dónde |
| --- | --- |
| Rutas de cobro, estado, QR y aviso de pey | `src/server.ts`, montadas con `@pagaqr/express` antes de cualquier parser |
| Conciliación programada | `GET /api/pagaqr/cron`, con `Authorization: Bearer` y el `CRON_SECRET` |
| Pedidos de la tienda | `src/orders.ts`: precios en el servidor y cada pedido ligado a la sesión del comprador |
| Preparación de la base | `src/prepare.ts`, con la cuenta dueña y en un paso aparte |
| Simulador de pey para probar en local | `dev/pey-simulador.mjs` |

La tienda no tiene páginas: expone la API que una interfaz propia consume. Por
eso se verifica con `verificar-despliegue.mjs --api`.

## Variables

Las mismas que la demo de Next, descritas en la
[referencia de entorno](../../docs/env-reference.md), con `DATABASE_URL` en
forma `mysql://`. Fuera de `127.0.0.1` la conexión a MySQL exige TLS que
verifique al servidor.

La preparación lee `PAGAQR_MIGRATOR_DATABASE_URL` (cuenta dueña),
`PAGAQR_APPLICATION_ACCOUNT` y, para crear la cuenta de aplicación si no
existe, `PAGAQR_APP_PASSWORD`.

## Otros motores

El cobro no depende del motor: para MongoDB o DynamoDB se cambia
`createMysqlPersistence` por el adaptador de ese motor y su preparación. Esas
variantes no tienen receta probada todavía.
