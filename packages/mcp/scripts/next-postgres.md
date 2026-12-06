# Tienda Next App Router con PagaQR y PostgreSQL

La tienda incluye catálogo de ejemplo, carrito, pedido con checkout CoDi y cronología. Los productos del ejemplo son ficticios.

## Instalación local

1. Usa la versión de Node de `.node-version`. Las versiones exactas están en `package.json` y `compatibility.json`.
2. Desde la raíz de un checkout de PagaQR con dependencias instaladas, empaca `pagaqr`, `@pagaqr/postgres`, `@pagaqr/checkout-react` y `@pagaqr/check` con `pnpm --filter <paquete> pack --pack-destination <directorio-absoluto>` por cada paquete. Usa los cuatro tarballs de la misma revisión.
3. En esta tienda ejecuta `pnpm --ignore-workspace add --save-exact <tarball-pagaqr> <tarball-postgres> <tarball-checkout-react> <tarball-check>`, con la ruta de cada archivo. Los pins de preparación local corresponden a esos artefactos. Consulta `installation_catalog` para identificar una combinación publicada cuando exista.
4. Configura PostgreSQL y crea un `.env.local` privado. Consulta `.env.example` para los nombres. Para usar la captura humana, ejecuta primero `pagaqr-capture` y `pagaqr-capture --webhook` en esta carpeta dentro de un repositorio que ignore `.env.local`. Agrega las demás variables al archivo sin copiar las líneas vacías del ejemplo.
5. Usa `PAGAQR_ENVIRONMENT=test`, la URL y cuenta del [simulador de Check](https://github.com/pagaqr/pagaqr/tree/main/packages/check), el nombre del comercio y el origen exacto. Omite `PEY_WEBHOOK_SECRETS` cuando uses el secreto singular capturado. Ejecuta `pnpm run dev` o bien `pnpm run build` y `pnpm start`. El SDK y la tienda preparan sus tablas en PostgreSQL.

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
- Registra en pey la URL HTTPS de la tienda con la ruta `/api/pagaqr/webhooks/pey`. Configura `PAGAQR_ENVIRONMENT=production`, `PEY_BASE_URL=https://api.pey.mx` y el origen HTTPS exacto. El operador carga `PEY_API_KEY`, `PEY_WEBHOOK_SECRETS` y las demás variables privadas en el desplegador.
- Programa `GET /api/pagaqr/cron` con `Authorization: Bearer` y el valor de `CRON_SECRET`. El ejemplo registra la entrega en PostgreSQL. Conecta la entrega física o digital de tu tienda a este paso de forma idempotente.
- Conserva el proxy y el renderizado dinámico. Next lee el nonce de la CSP de la solicitud e incorpora ese mismo valor en los scripts.
