# Destino Netlify

> Ficha del despliegue de la tienda demo en Netlify: cómo se construye, qué
> variables lleva, cómo se publica y la evidencia.
>
> **Última actualización:** 2026-12-05

---

## Resumen

| Campo | Valor |
| --- | --- |
| Runtime | Next.js Runtime de Netlify (`@netlify/plugin-nextjs` v5), declarado en `apps/demo/netlify.toml` |
| Build | `pnpm run build` desde `apps/demo`: compila los paquetes del SDK, corre `pagaqr-check env` y luego `next build` |
| Node | 26.14.0 (`NODE_VERSION`) |
| Servidor | Una función, `___netlify-server-handler`, sirve las rutas de la tienda y de pagos |
| Estáticos | Lo que el runtime deja en `.netlify/static`. El directorio `.next` no se publica |
| Base de datos | Proyecto propio en Neon, conexión directa con `sslmode=verify-full` |
| Salud | `GET /api/health`: 200 solo si los pagos arrancaron y la base de datos responde |

## Variables

Las mismas que en Vercel ([runbook](../runbooks/desplegar-la-demo.md)), solo
en el contexto **production** de Netlify y las secretas marcadas como secretas.
`PAGAQR_STORE_ORIGIN` apunta al dominio del sitio.

La preparación de la base corre aparte, una sola vez, con el rol dueño. Usa
la misma imagen `demo-prepare` que Compose y Cloud Run, y el despliegue solo
recibe la conexión del rol de aplicación.

## pey

pey solo deja leer con `GET /bank-account/{id}` las cuentas registradas por la
API con la misma llave. Por eso el sitio tiene sus propias piezas:

- una llave para él solo, con su webhook apuntando a
  `/api/pagaqr/webhooks/pey`;
- una cuenta de cobro registrada con `POST /bank-account` y esa llave.

Compartir la llave con otro despliegue mandaría los avisos de pago al webhook
del otro.

## Despliegue

Desde `apps/demo`, con la CLI de Netlify y el sitio vinculado:

```bash
netlify deploy --build --prod
```

Y luego se publica con el paso de [Conciliación](#conciliación), que sube el
servidor y la función programada.

El sitio tiene que ser público en producción, porque pey entrega ahí sus
avisos. La protección de Netlify queda solo para los *previews* («Previews
only»).

## Conciliación

Netlify no ejecuta el `crons` de `vercel.json`. La reemplaza la *scheduled
function* `apps/demo/netlify/functions/pagaqr-cron.mts`, que cada minuto llama
a `/api/pagaqr/cron` con `Authorization: Bearer` y el `CRON_SECRET`.

La CLI 27 publica solo una de las dos carpetas de funciones. Para que viajen
juntas, la programada se copia junto al servidor antes de publicar:

```bash
cp netlify/functions/pagaqr-cron.mts .netlify/functions-internal/
netlify deploy --prod --no-build --dir .netlify/static --functions .netlify/functions-internal
```

El despliegue lista dos funciones: `___netlify-server-handler` y `pagaqr-cron`.

## Evidencia

| Entorno | Estado |
| --- | --- |
| Netlify, producción (`pagaqr-demo-cloud.netlify.app`) | La salud respondió 200, la página principal también, y se creó un pedido (201) contra pey con la cuenta registrada por la API (`ACTIVE`) |
| Archivos del servidor | No se publican: una ruta de `.next/server` responde 404 |
| Conciliación | `pagaqr-cron` corrió en su minuto programado y terminó sin error (546 ms) |
