# Destino Docker Compose

> Ficha del destino de despliegue en contenedores: la imagen de la tienda
> demo, la pila de `compose.yaml`, sus comandos y la evidencia. La misma
> imagen es la base para [Cloud Run](cloud-run.md).
>
> **Última actualización:** 2026-12-05

---

## Resumen

| Campo | Valor |
| --- | --- |
| Imagen de la tienda | Etapa `demo` del `Dockerfile`: servidor autónomo de Next (`output: "standalone"`), usuario `node`, escucha `0.0.0.0:$PORT` (3000 por omisión) |
| Preparación | Etapa `demo-prepare`: `apps/demo/dev/compose-prepare.mjs` crea el rol de aplicación y corre la misma preparación de un despliegue (`prepare-database.mjs`) con el rol dueño |
| TLS | `demo-tls` emite una CA propia de la pila y el certificado de `demo-db`; la preparación y la tienda se conectan con `sslmode=verify-full` y confían en esa CA con `NODE_EXTRA_CA_CERTS` |
| Perfiles | `demo` (base de datos, preparación y tienda) y `demo-sandbox` (simulador de pey y sus controles de prueba) |
| Redes | `demo-data` interna (base de datos, preparación y tienda) y `demo-sandbox` (tienda y simulador); el simulador no alcanza la base de datos |
| Salud | `GET /api/health`: 200 solo si los pagos arrancaron y la base de datos responde; 503 sin detalle en otro caso |
| Persistencia | Volumen `demo-data`; un reinicio conserva los pedidos |

## Preparación y roles

La base de datos la prepara una sola vez, antes de que arranque la tienda, el
servicio `demo-prepare` con el rol dueño (`pagaqr_owner`). Aplica las
migraciones del SDK y la tabla de la tienda, crea o actualiza el rol de
aplicación `pagaqr_demo_app` (solo `LOGIN`, sin `CREATE` en el esquema) y le
concede lo justo con `grantApplicationRole` más los permisos de
`store_orders`. Repetirla no cambia nada.

La tienda se conecta con el rol de aplicación y nunca migra. Como `demo-db`
no es una base local de pruebas, el perfil de base de datos de la demo exige
el rol preparado y `sslmode=verify-full`, igual que en Vercel. Por eso la pila
habla TLS con un certificado emitido para el nombre `demo-db`.

Cada paso falla por su cuenta:

| Falta | Qué falla |
| --- | --- |
| La preparación | La salud responde 503 y el contenedor queda `unhealthy` |
| La contraseña sintética del dueño | No arranca `demo-db` |
| La contraseña sintética de la aplicación | `demo-prepare` sale con código 1 y nombra la variable, nunca su valor |
| El simulador de pey (perfil `demo-sandbox`) | El arranque de los pagos falla y la salud responde 503 |

## Comandos

Ningún secreto tiene valor por omisión. Todos son sintéticos.

```sh
docker build --target demo-prepare --tag pagaqr-demo-prepare:local .
docker build --target demo --tag pagaqr-demo:local .
docker build --target mock --tag pagaqr-compose-pey:local .

export PAGAQR_STACK_PROJECT=pagaqr-demo-local PAGAQR_STACK_DEMO_PORT=38080
export PAGAQR_STACK_DB_PASSWORD=... PAGAQR_STACK_APP_PASSWORD=... PAGAQR_STACK_CONTROL_TOKEN=...
export PAGAQR_STACK_PEY_API_KEY=... PAGAQR_STACK_WEBHOOK_SECRET=whsec_... \
  PAGAQR_STACK_PHONE_KEY=... PAGAQR_STACK_CRON_SECRET=...
docker compose --profile demo --profile demo-sandbox up -d --no-build --wait
curl -s http://127.0.0.1:38080/api/health
docker compose --profile demo --profile demo-sandbox down --volumes
```

El origen de la tienda es `http://127.0.0.1:$PAGAQR_STACK_DEMO_PORT`: el
navegador debe usar ese puerto. La entrega de pedidos pagados corre con
`GET /api/pagaqr/cron` y `CRON_SECRET`. En Compose la llama quien programe
la tarea; la pila no trae un programador.

| Orden | Para qué |
| --- | --- |
| `TEST_PROFILE=ligero pnpm vitest run --project repo-docker` | Construye las imágenes y corre el humo de salud, además del humo de `compose-shop` |
| `PAGAQR_COMPOSE_DEMO_IMAGE=... PAGAQR_COMPOSE_PREPARE_IMAGE=... PAGAQR_COMPOSE_PEY_IMAGE=... pnpm -C apps/demo e2e:compose` | Recorrido común en Chromium contra la pila, con imágenes ya construidas |

## Capacidades efectivas

El recorrido de navegador (`apps/demo/e2e/compose/`) comprueba contra los
contenedores:

- El QR se muestra y la página pasa a «Pagado» tras el aviso firmado, sin
  recargar.
- Un aviso reentregado deja una sola confirmación, y dos corridas del cron
  una sola entrega. Ambas se comprueban por SQL.
- El estado pagado sobrevive a la recarga.
- Un aviso con firma inválida no confirma el pedido.
- El pedido de otra sesión responde 404.
- La política CSP con nonce se cumple sin violaciones.
- Ninguna llave, secreto ni token de control aparece en las respuestas que
  recibe el navegador, en los archivos estáticos del contenedor ni en sus
  registros.

El humo de salud (`test/repo/docker-demo-health.test.ts`) comprueba la
preparación con el dueño, que la tienda conecte solo con el rol de aplicación
(sin superusuario ni `CREATE`) y que un reinicio conserve los pedidos.
También cubre las fallas de la tabla anterior.

## Cloud Run

La etapa `demo` no depende de Compose: lee `PORT`, escucha en todas las
interfaces, corre sin privilegios y no lleva secretos de build. Su despliegue
tiene [ficha propia](cloud-run.md).

La variante `linux/amd64`, construida en una Mac arm64 con
`docker buildx build --platform linux/amd64 --target demo --output type=oci,dest=demo-amd64.tar .`,
dio el digest de manifiesto:

```text
sha256:0aeaec2a09c9131c4792776ac524761b6814b96f9b9445d00769b1485a11eed9
```

El digest corresponde al árbol del commit que lo registra. Cualquier cambio
en el contexto de build produce otro.

## Evidencia

| Entorno | Estado |
| --- | --- |
| Docker Desktop, macOS arm64 (local) | Humo de salud con 4 casos en verde y recorrido de navegador con 4 casos en verde |
| Mutaciones (local) | Sin migraciones en la preparación, la salud queda en rojo. Si el simulador no entrega el aviso, la transición a «Pagado» queda en rojo. Los demás casos siguen en verde |
| Imagen `linux/amd64` | Construida localmente con emulación. Digest arriba |
| CI en Linux | `pagaqr-ci-compose-browser` verde, y `docker-demo-health` con 4 de 4 casos en `repo-docker` ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) |
