# Destino Cloud Run

> Ficha del despliegue de la tienda demo en Cloud Run: cómo se construye, qué
> variables lleva, cómo se publica solo si pasa la verificación y la evidencia.
>
> **Última actualización:** 2026-12-05

---

## Resumen

| Campo | Valor |
| --- | --- |
| Imágenes | `demo` y `demo-prepare` del `Dockerfile` raíz, construidas con Cloud Build (`apps/demo/cloudbuild.yaml`) y guardadas en Artifact Registry |
| Servidor | Servicio de Cloud Run con la imagen `demo`, puerto 3000, de 0 a 2 instancias. Lee `PORT`, corre sin privilegios y no lleva secretos de build |
| Preparación | Job de Cloud Run con la imagen `demo-prepare` y el comando `node --conditions=react-server dev/prepare-database.mjs`. Aplica el esquema con el rol dueño antes de cada despliegue. El rol de aplicación ya existe: Neon no deja crearlo ni alterarlo desde SQL (42501) |
| Base de datos | Proyecto propio en Neon, conexión directa con `sslmode=verify-full` |
| Conciliación | Cloud Scheduler llama cada minuto a `/api/pagaqr/cron` |
| Salud | `GET /api/health`: 200 solo si los pagos arrancaron y la base de datos responde |

## Variables

Las no secretas van en un archivo YAML que no entra al repositorio. La
plantilla es `apps/demo/cloud-run.env.example.yaml`: se copia a
`apps/demo/cloud-run.env.yaml`, que está ignorado.

| Variable | Dónde vive |
| --- | --- |
| `PAGAQR_ENVIRONMENT`, `PEY_BASE_URL`, `PEY_API_KEY_ID`, `PEY_BANK_ACCOUNT_ID`, `PEY_APPROVED_CLABE`, `PAGAQR_STORE_ORIGIN`, `PAGAQR_MERCHANT_NAME` | `cloud-run.env.yaml` |
| `DATABASE_URL`, `PEY_API_KEY`, `PEY_WEBHOOK_SECRETS`, `PAGAQR_PHONE_KEY_SECRET`, `CRON_SECRET` | Secret Manager, montados en el servicio |
| `PAGAQR_MIGRATOR_DATABASE_URL` | Secret Manager, montados solo en el job de preparación |

Los secretos se crean desde la terminal, sin pasar por el historial ni por un
chat: `gcloud secrets create NOMBRE --data-file=-` y se pega el valor. El
significado de cada variable está en la
[referencia de entorno](../env-reference.md).

## pey

pey solo deja leer con `GET /bank-account/{id}` las cuentas registradas por la
API con la misma llave. Una cuenta dada de alta desde el Portal responde 404 y
la salud se queda en 503 con `bank_account_unavailable`. Por eso el despliegue
tiene sus propias piezas:

- una llave para él solo, con su webhook apuntando a
  `/api/pagaqr/webhooks/pey` del servicio;
- una cuenta de cobro registrada con `POST /bank-account` y esa llave.

Compartir la llave con otro despliegue mandaría los avisos de pago al webhook
del otro.

## Despliegue con compuerta

Cloud Run deja desplegar una revisión **sin tráfico** y con una etiqueta que le
da su propia URL. La revisión se verifica ahí y recibe el tráfico solo si la
verificación sale en verde. Si falla, el servicio sigue atendiendo con la
revisión anterior y no hay nada que revertir.

La receta completa, desde un clon limpio, está en el
[inicio rápido](../inicio-rapido.md#cloud-run). Los pasos de la compuerta son:

```bash
gcloud run deploy pagaqr-demo --image="$REGISTRO/demo:$TAG" \
  --env-vars-file=apps/demo/cloud-run.env.yaml --set-secrets=... \
  --no-traffic --tag=candidato
node apps/demo/dev/verificar-despliegue.mjs "$CANDIDATO" --origen "$TIENDA" --evidencia evidencia.json \
  && gcloud run services update-traffic pagaqr-demo --to-tags=candidato=100
```

`--origen` hace que el verificador se presente como la tienda canónica: el
servidor solo acepta pedidos con el `Origin` configurado en
`PAGAQR_STORE_ORIGIN`.

**Límite:** la compuerta la ejecuta quien despliega. Cloud Run no trae un
paso que la exija, como sí lo hacen las *Deployment Checks* de Vercel.

## Verificación

`apps/demo/dev/verificar-despliegue.mjs` revisa la tienda desplegada contra su
URL pública. No cobra ni necesita secretos:

- la salud (200 y sin caché);
- la CSP con un *nonce* distinto por documento que firma cada `<script>`, y
  las cabeceras `nosniff`, `same-origin` y HSTS;
- un pedido creado (201) con cookie `HttpOnly`, `SameSite=Lax` y `Secure`, y el
  rechazo de un pedido desde otro origen (403);
- que un pedido ajeno y uno inexistente respondan el mismo 404, y que el estado
  de un pedido nuevo sea `pending`;
- que un aviso con firma falsa responda 401 y el cron sin secreto también;
- que los métodos no admitidos respondan 405 y que los archivos del servidor no
  se publiquen.

Con `--evidencia archivo.json` deja el resultado con fecha y URL.

## Conciliación

Cloud Run no trae trabajos programados. La conciliación la dispara el job
`pagaqr-demo-cron` de Cloud Scheduler: cada minuto hace
`GET /api/pagaqr/cron` con `Authorization: Bearer` y el `CRON_SECRET`. Se crea
una sola vez:

```bash
gcloud scheduler jobs create http pagaqr-demo-cron --location=us-central1 \
  --schedule="* * * * *" --uri="$TIENDA/api/pagaqr/cron" --http-method=GET \
  --headers="Authorization=Bearer $(gcloud secrets versions access latest --secret=pagaqr-cron-secret)"
```

## Evidencia

| Entorno | Estado |
| --- | --- |
| Cloud Run, producción (`pagaqr-demo-503290075516.us-central1.run.app`) | `verificar-despliegue.mjs`: 17 de 17 comprobaciones en verde (2026-12-05) |
| Compuerta | Una revisión sin tráfico pasó 17 de 17 en su URL etiquetada y luego recibió el 100 % del tráfico (2026-12-05) |
| Preparación | El job terminó con código 0 |
| Conciliación | La primera corrida de `pagaqr-demo-cron` recibió 200 |
| Clon limpio | La receta del [inicio rápido](../inicio-rapido.md#cloud-run) corrió completa el 2026-12-05 (`f0025bf`): construcción, preparación, candidata 17 de 17 y tráfico |
| Compuerta en rojo | Con una cuenta de cobro equivocada la candidata falló y no recibió tráfico |
