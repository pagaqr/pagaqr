# Variables de entorno

> Referencia de las variables que inspecciona el SDK y de los controles de
> ejecución de pruebas.
>
> **Última actualización:** 2026-12-02

---

## SDK

Al arrancar, `createPagaqr` inspecciona estas variables de `process.env`.

| Variable | Valores | Por defecto | Qué comprueba |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_*` | Cadena o ausente | Ausente | El SDK rechaza el arranque con `public_secret` si el nombre contiene `PEY` y también `KEY` o `SECRET`. También lo rechaza si el valor contiene la llave de la pasarela o cualquiera de los secretos de aviso que recibió la fábrica |
| `NODE_TLS_REJECT_UNAUTHORIZED` | Cadena o ausente | Ausente | Con `0`, el SDK rechaza el arranque con `insecure_tls`, en cualquier ambiente y antes de consultar la cuenta. Así la llave nunca viaja por una conexión con la verificación de certificados apagada |

El prefijo y el nombre se comparan sin distinguir mayúsculas. La coincidencia
con un secreto distingue mayúsculas. La tienda elige cómo cargar y nombrar sus
variables privadas. El SDK recibe sus valores por las dependencias de la
fábrica. Comprueba el runtime con `process.versions.node` y rechaza Edge.

### Configuración que aporta la tienda

| Opción | Valores admitidos |
| --- | --- |
| `config.environment` | `production` o `test`. Es una opción del SDK |
| `config.gatewayBaseUrl`, `gateway.baseUrl` | Deben coincidir exactamente, incluida una barra final si existe. Una discrepancia devuelve `gateway_url_mismatch` antes de consultar la cuenta. En producción, la configuración usa la URL oficial exacta del perfil. En pruebas, usa la del simulador de la tienda |
| `config.bankAccountId`, `store.bankAccountId`, `gateway.bankAccountId` | Los tres identifican la misma cuenta bancaria activa con una cadena no vacía. El arranque informa `store_account_mismatch` o `gateway_account_mismatch` si el correspondiente difiere de la configuración |
| `config.approvedClabe`, `config.clabe` | `approvedClabe` tiene 18 dígitos y coincide con la devuelta por la pasarela. En producción, `clabe` tiene dígito de control válido, coincide con la aprobada y queda fuera de la lista de prueba |
| `config.webhookSecrets` | Uno o más secretos `whsec_` con 24 a 64 bytes en base64 cada uno. En producción quedan fuera los secretos de prueba del perfil |
| `config.pushExpirationSeconds`, `config.qrExpirationSeconds` | Enteros de al menos 360 segundos |
| `startup.apiKey`, `store.apiKeyId` | Llave privada que usa el adaptador y el identificador que pey asignó a esa misma llave |
| `phoneKeySecret` | Cadena privada de al menos 32 bytes en UTF-8 |
| `limits.push`, `limits.store` | `max` y `windowMs` enteros seguros positivos. Ventanas deslizantes de 600 000 ms por teléfono y 3 600 000 ms por tienda, con máximos predeterminados de 3 y 60 intentos |
| `limits.chargesEnabled` | Booleano, `true` por defecto |
| `storeOrigin` | Origen canónico HTTP o HTTPS, con puerto si corresponde y sin ruta ni barra final |

[Ejemplo de composición](../packages/pagaqr/README.md#composición).

## Tienda de demo

Las lee `apps/demo/src/pagaqr/config.ts`. Cada una ausente o inválida deja las rutas del pago en `503` y aparece por su nombre, nunca por su valor, en el evento `payments_unavailable`. Cómo cargarlas: [desplegar la demo](runbooks/desplegar-la-demo.md).

| Variable | Rango | Notas |
| --- | --- | --- |
| `DATABASE_URL` | URL directa `postgres://` o `postgresql://` del rol de aplicación | Pedidos, pagos y almacenes compartidos. Vercel exige `sslmode=verify-full`, también con cuenta de prueba (`apps/demo/src/store/database-profile.ts:40`) |
| `PAGAQR_ENVIRONMENT` | `production` o `test` | En `production`, `PEY_BASE_URL` es la oficial y el origen es HTTPS |
| `PEY_BASE_URL` | URL HTTP o HTTPS | En `production`, exactamente `https://api.pey.mx` |
| `PEY_API_KEY`, `PEY_API_KEY_ID`, `PEY_BANK_ACCOUNT_ID` | No vacías | La llave, su identificador y la cuenta de cobro |
| `PEY_APPROVED_CLABE` | 18 dígitos | La CLABE aprobada de la cuenta |
| `PEY_WEBHOOK_SECRETS` | Uno o más `whsec_…`, separados por coma | Varios mientras dura una rotación |
| `PAGAQR_PHONE_KEY_SECRET` | Al menos 32 bytes | Clave de la huella del celular |
| `PAGAQR_STORE_ORIGIN` | Origen canónico, sin ruta ni barra final | HTTPS en `production` |
| `PAGAQR_MERCHANT_NAME` | No vacía, hasta 120 caracteres | El «Pagarás a» del checkout |
| `PAGAQR_DELIVERY_TERMS` | Hasta 500 caracteres | Cómo y cuándo entrega el comercio; el comprador lo acepta con el pedido. Obligatoria en `production`. En `test` sin ella, la tienda avisa que es una demostración |
| `CRON_SECRET` | Al menos 32 bytes | El Bearer del trabajo programado; Vercel Cron lo envía con ese nombre |

Para preparar el esquema en una terminal del operador, `pnpm -C apps/demo
db:prepare` lee `PAGAQR_MIGRATOR_DATABASE_URL` con el rol dueño y
`PAGAQR_APPLICATION_ROLE` con el nombre del rol de ejecución
(`apps/demo/dev/prepare-database.mjs:6`). La tienda usa el esquema ya
preparado con `DATABASE_URL`.

## Pruebas

| Variable | Valores | Por defecto | Qué hace |
| --- | --- | --- | --- |
| `TEST_PROFILE` | `rapido`, `eficiente`, `ligero` | `ligero` | Elige cuántos workers usa cada batería de pruebas. Un nombre inexacto falla y dice cuáles valen. El CI fija `eficiente` |
| `VITEST_MAX_WORKERS` | entero ≥ 1 | — | Gana al perfil en todas las baterías y se acota a núcleos − 1. Un valor inválido falla |

La tabla de workers por batería y perfil está en
[test/execution-profiles.md](../test/execution-profiles.md).
