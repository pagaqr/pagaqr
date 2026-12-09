# Tienda Next App Router con PagaQR y PostgreSQL

La tienda incluye catálogo de ejemplo, carrito, pedido con checkout CoDi y cronología. Los productos del ejemplo son ficticios.

## Instalación local

1. Usa la versión de Node de `.node-version`. Las versiones exactas están en `package.json` y `compatibility.json`.
2. Desde la raíz de un checkout de PagaQR con dependencias instaladas, empaca `pagaqr`, `@pagaqr/postgres`, `@pagaqr/checkout-react` y `@pagaqr/check` con `pnpm --filter <paquete> pack --pack-destination <directorio-absoluto>` por cada paquete. Usa los cuatro tarballs de la misma revisión.
3. En esta tienda ejecuta `pnpm --ignore-workspace add --save-exact <tarball-pagaqr> <tarball-postgres> <tarball-checkout-react> <tarball-check>`, con la ruta de cada archivo. Los pins de preparación local corresponden a esos artefactos. Consulta `installation_catalog` para identificar una combinación publicada cuando exista.
4. Vincula la tienda a su proyecto de Vercel e identifica el dominio HTTPS de Production. Ten a la mano la URL directa del dueño de PostgreSQL con `sslmode=verify-full`, la llave de pey y un token limitado al equipo del proyecto.
5. Desde la carpeta de la tienda, la persona corre `npx -y -p @pagaqr/mcp pagaqr-setup` en una terminal interactiva. El instalador prepara el esquema y el rol de aplicación, pide las credenciales con entrada oculta y confirma los cambios antes de aplicarlos. Para probar este corte con un tarball local, usa `npx -y -p ./pagaqr-mcp-0.8.0.tgz pagaqr-setup`.

`pnpm run build` ejecuta el Check de la tienda antes de compilar Next. Check coteja los archivos revisados y el SQL que aplica el adaptador PostgreSQL instalado, mediante una conexión simulada. Si falla un control, detiene la publicación. Para desarrollo local, `pnpm run dev` usa los nombres de `.env.example` y admite el simulador de `@pagaqr/check`.

### Actualizar PagaQR

El Check guarda las huellas de los archivos de pago y de las migraciones de `@pagaqr/postgres` de la versión con la que se generó la tienda. Si actualizas solo un paquete, el build se detiene con `SQL used by the installed PostgreSQL adapter` o con un archivo revisado distinto: es el lado seguro, no una falla de tu tienda. Deja los paquetes de PagaQR en las versiones exactas que fijó el instalador en `package.json`. Para pasar a una versión nueva, genera la tienda con `@pagaqr/mcp` de esa versión y lleva a ella tu catálogo y tu diseño.

## Aviso de privacidad del integrador

Configura estas variables públicas de la tienda antes de arrancar el checkout. Usa
la [guía de privacidad del checkout](https://github.com/pagaqr/pagaqr/blob/main/docs/compliance/privacidad-del-checkout.md)
para preparar y revisar tu aviso.

| Variable | Contenido |
| --- | --- |
| `PAGAQR_PRIVACY_CONTROLLER` | Nombre del responsable de los datos. |
| `PAGAQR_PRIVACY_ADDRESS` | Domicilio del responsable que publicará el aviso. |
| `PAGAQR_PRIVACY_CONTACT` | Correo del canal para derechos y limitación de uso. |
| `PAGAQR_PRIVACY_NOTICE_VERSION` | Identificador de la versión publicada, de hasta 64 letras ASCII, números, puntos, guiones o guiones bajos. |
| `PAGAQR_PRIVACY_NOTICE_TEXT` | Texto integral de tu aviso, con finalidades, encargados, conservación, derechos y procedimiento de cambios. |

Verifica que `/privacidad` muestre tu identidad y la versión configurada.
El checkout enlaza al aviso antes de solicitar el celular y exige una
manifestación separada. El cobro por QR prescinde del celular. Cada cambio
del aviso usa una versión nueva y conserva la constancia de la anterior.
El checkout queda fuera de servicio si falta la configuración del aviso,
y el servidor rechaza el push si falta la manifestación vigente.

## Operación

- El pedido muestra el total del servidor y el nombre del comercio. El checkout ofrece QR o envío al celular. La sesión del comprador autoriza el estado, la imagen y la cronología.
- Registra en el Portal de pey la URL HTTPS de la tienda con la ruta `/api/pagaqr/webhooks/pey`. En el instalador elige el modo que corresponde a tu cuenta. Captura las credenciales solo en su terminal y confirma el proyecto de Vercel. Las variables de pago se cargan en Production.
- Programa `GET /api/pagaqr/cron` con `Authorization: Bearer` y el valor de `CRON_SECRET`. El ejemplo registra la entrega en PostgreSQL. Conecta la entrega física o digital de tu tienda a este paso de forma idempotente.
- Conserva el proxy y el renderizado dinámico. Next lee el nonce de la CSP de la solicitud e incorpora ese mismo valor en los scripts.
