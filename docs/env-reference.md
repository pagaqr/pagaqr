# Variables de entorno

> Referencia de las variables que inspecciona el SDK y de los controles de
> ejecución de pruebas.
>
> **Última actualización:** 2026-12-02

---

## SDK

Al arrancar, `createPagaqr` inspecciona esta familia de `process.env`.

| Variable | Valores | Por defecto | Qué comprueba |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_*` | Cadena o ausente | Ausente | El SDK rechaza el arranque con `public_secret` si el nombre contiene `PEY` y también `KEY` o `SECRET`. También lo rechaza si el valor contiene la llave de la pasarela o cualquiera de los secretos de aviso que recibió la fábrica |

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

## Pruebas

| Variable | Valores | Por defecto | Qué hace |
| --- | --- | --- | --- |
| `TEST_PROFILE` | `rapido`, `eficiente`, `ligero` | `ligero` | Elige cuántos workers usa cada batería de pruebas. Un nombre inexacto falla y dice cuáles valen. El CI fija `eficiente` |
| `VITEST_MAX_WORKERS` | entero ≥ 1 | — | Gana al perfil en todas las baterías y se acota a núcleos − 1. Un valor inválido falla |

La tabla de workers por batería y perfil está en
[test/execution-profiles.md](../test/execution-profiles.md).
