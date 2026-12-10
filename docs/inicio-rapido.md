# Inicio rápido

> Una receta por escenario: los comandos mínimos para dejar la tienda cobrando
> con CoDi y con la protección de PagaQR, y el comando que comprueba que quedó
> protegida, no solo instalada.
>
> **Última actualización:** 2026-12-05

---

## Contenido

- [Antes de cualquier receta](#antes-de-cualquier-receta)
- [Qué queda protegido](#qué-queda-protegido)
- [Vercel con Next.js y PostgreSQL](#vercel-con-nextjs-y-postgresql)
- [Docker Compose en local](#docker-compose-en-local)
- [Cloud Run](#cloud-run)
- [Netlify](#netlify)
- [Express con MySQL, MongoDB o DynamoDB](#express-con-mysql-mongodb-o-dynamodb)
- [Tienda nueva con el instalador MCP](#tienda-nueva-con-el-instalador-mcp)

## Antes de cualquier receta

Cada receta con comprobación documentada incluye al final su fecha y resultado
desde un clon limpio.

Lo que piden todas:

- **Node 26.14.0, pnpm 12.25.1 y git.**
- **Una llave de pey para ese despliegue**, con su webhook apuntando a
  `https://TU-TIENDA/api/pagaqr/webhooks/pey`. Una llave por despliegue: si
  dos comparten llave, los avisos de uno llegan al otro.
- **La cuenta de cobro registrada por la API con esa misma llave**
  (`POST /bank-account`). pey solo deja leer con la llave las cuentas que ella
  registró. Una cuenta dada de alta desde el Portal responde 404, y la tienda
  no arranca a cobrar (`bank_account_unavailable`).
- **Una base PostgreSQL** con un rol dueño, que prepara el esquema, y un rol de
  aplicación ya creado, que es el único que usa la tienda. En una base alojada
  el rol lo crea el proveedor; en Neon, desde su consola o con
  `neonctl roles create`.

Los valores no se escriben en ningún chat, mensaje ni línea de comandos: se
cargan directo en el gestor de secretos de la plataforma. El significado de
cada variable está en la [referencia de entorno](env-reference.md).

`pagaqr`, `@pagaqr/postgres`, `@pagaqr/checkout-react`, `@pagaqr/check` y
`@pagaqr/mcp` están en npm. Las recetas parten de un clon porque despliegan las
tiendas de ejemplo del repositorio, y los adaptadores de MySQL, MongoDB,
DynamoDB y Express todavía se instalan desde él.

## Qué queda protegido

Al terminar cualquier receta, la tienda corre el SDK completo. No hay nada
que activar:

| Protección | Qué hace | Cómo se comprueba |
| --- | --- | --- |
| Firma del aviso | Un aviso de pago sin la firma de pey se rechaza con 401 y no toca ningún pedido | El verificador manda un aviso con firma falsa |
| Consulta a pey antes de confirmar | Un aviso válido no basta: la tienda consulta la transacción en pey y coteja cuenta, cobro y monto en centavos | Suite de contrato y pruebas de mutación del SDK en el CI |
| Una sola confirmación por pedido | Un aviso repetido o un segundo pago no confirman dos veces; el dinero de más queda como incidencia | Suite de contrato en los cuatro motores, en el CI |
| Devoluciones protegidas | Un pago confirmado nunca aparece entre las incidencias por devolver, ni si después llega una discrepancia ni si otra confirmación se cruza; la incidencia sigue en el historial | Suite de contrato, casos de devolución, en el CI |
| Rastro del pedido | Cada cobro, aviso, conciliación e incidencia queda en la cronología del pedido | Suite de contrato, cronología, en el CI |

El verificador revisa la tienda desplegada sin cobrar: lo que alcanza un
extraño desde internet. Las protecciones que solo se ven al pagar están
probadas en el CI sobre el mismo código. Para verlas con dinero real, el
[runbook del cobro real](runbooks/cobro-real-demo.md) hace un cobro de un
centavo de punta a punta.

## Vercel con Next.js y PostgreSQL

Despliega la demo del repositorio, la misma tienda Next y PostgreSQL que genera
el instalador MCP. El despliegue completo, con la compuerta de Vercel, está en
el [runbook de la demo](runbooks/desplegar-la-demo.md).

**Qué necesitas antes:**

- Un proyecto de Vercel en un plan que admita trabajos programados cada minuto
  (Pro), con **Root Directory** `apps/demo`, Node 26.x, la CLI iniciada
  (`vercel login`) y el sitio de producción en `https://TU-PROYECTO.vercel.app`.
- Una base PostgreSQL con su rol dueño y un rol de aplicación **creado con SQL
  por el dueño**, sin más privilegios que `LOGIN`. En Neon, el rol que crean
  la consola o `neonctl roles create` hereda privilegios de administración, y
  la tienda se niega a cobrar con él (`database_role_overprivileged`).
- En el entorno **Production** del proyecto: `DATABASE_URL` (del rol de
  aplicación, con `sslmode=verify-full`), `PAGAQR_ENVIRONMENT`,
  `PEY_BASE_URL`, `PEY_API_KEY`, `PEY_API_KEY_ID`, `PEY_BANK_ACCOUNT_ID`,
  `PEY_APPROVED_CLABE`, `PEY_WEBHOOK_SECRETS`, `PAGAQR_PHONE_KEY_SECRET`,
  `PAGAQR_STORE_ORIGIN`, `PAGAQR_MERCHANT_NAME` y `CRON_SECRET`. Se cargan con
  `vercel env add NOMBRE production --sensitive` y el valor se pega en la
  terminal.

**Comandos:**

1. Clonar e instalar:

   ```bash
   git clone https://github.com/pagaqr/pagaqr && cd pagaqr && pnpm install --frozen-lockfile
   ```

2. Vincular el proyecto:

   ```bash
   vercel link --yes --project TU_PROYECTO --scope TU_EQUIPO
   ```

3. Preparar el esquema con el rol dueño. La URL del dueño se pega oculta y no
   queda en el historial:

   ```bash
   read -rs PAGAQR_MIGRATOR_DATABASE_URL && export PAGAQR_MIGRATOR_DATABASE_URL PAGAQR_APPLICATION_ROLE=pagaqr_demo_app && pnpm --filter pagaqr --filter @pagaqr/postgres build && pnpm -C apps/demo db:prepare
   ```

4. Desplegar a producción:

   ```bash
   vercel deploy --prod
   ```

5. Verificar la tienda publicada:

   ```bash
   node apps/demo/dev/verificar-despliegue.mjs https://TU-PROYECTO.vercel.app --evidencia evidencia.json
   ```

La conciliación ya viaja en `apps/demo/vercel.json`: Vercel Cron llama cada
minuto a `/api/pagaqr/cron` con el `CRON_SECRET`.

**Lo que comprueba el paso 3:** termina con
`Store and payment schema prepared for the application role`.

**Lo que comprueba el paso 5:** termina con

```text
17 de 17 comprobaciones en verde
```

**Corrida desde un clon limpio:** 2026-12-05, de 22:27 a 22:28 UTC, en un
proyecto y una base nuevos (`054a486`): 17 de 17. Una corrida anterior, con el
rol creado por `neonctl`, dio 11 de 17 y la salud en 503 con
`database_role_overprivileged`; con el rol creado por SQL quedó en verde.

## Docker Compose en local

Detalle del destino en su [ficha](adapters/docker-compose.md). Cobra contra el
simulador de pey que trae la pila, sin llave real ni dinero: sirve para ver la
protección completa antes de desplegar.

**Qué necesitas antes:**

- Docker con Compose v2 y unos 5 GB libres para las tres imágenes.
- Node 26.14.0, pnpm 12.25.1, git y `openssl`.
- El puerto 3000 libre en `127.0.0.1`.

Los secretos de la pila son sintéticos: el paso 3 los genera en la terminal y
no salen de ella.

**Comandos:**

1. Clonar e instalar:

   ```bash
   git clone https://github.com/pagaqr/pagaqr && cd pagaqr && pnpm install --frozen-lockfile
   ```

2. Construir las tres imágenes:

   ```bash
   docker build --target demo-prepare --tag pagaqr-demo-prepare:local . && docker build --target demo --tag pagaqr-demo:local . && docker build --target mock --tag pagaqr-compose-pey:local .
   ```

3. Generar los secretos sintéticos de la pila:

   ```bash
   for v in DB_PASSWORD APP_PASSWORD PEY_API_KEY PHONE_KEY CRON_SECRET CONTROL_TOKEN; do export PAGAQR_STACK_$v=$(openssl rand -hex 24); done; export PAGAQR_STACK_WEBHOOK_SECRET=whsec_$(openssl rand -base64 32) PAGAQR_STACK_DEMO_PORT=3000 PAGAQR_STACK_PROJECT=pagaqr-local
   ```

4. Levantar la base, la preparación, la tienda y el simulador:

   ```bash
   docker compose --profile demo --profile demo-sandbox up -d --no-build --wait
   ```

5. Verificar la tienda:

   ```bash
   node apps/demo/dev/verificar-despliegue.mjs http://127.0.0.1:3000 --evidencia evidencia.json
   ```

Para apagarla y borrar sus datos:
`docker compose --profile demo --profile demo-sandbox down --volumes`.

**Lo que comprueba el paso 5:** termina con

```text
17 de 17 comprobaciones en verde
```

En `http` el verificador no exige HSTS ni la cookie `Secure`; las demás
comprobaciones son las mismas que en un despliegue.

**Corrida desde un clon limpio:** 2026-12-05, de 20:47 a 20:48 UTC, con las
imágenes ya en la caché de Docker (`9cdbfbd`): 17 de 17.

## Cloud Run

Detalle del destino en su [ficha](adapters/cloud-run.md).

**Qué necesitas antes:**

- Un proyecto de Google Cloud con Cloud Build, Cloud Run, Artifact Registry
  (un repositorio Docker llamado `pagaqr`) y Secret Manager.
- En Secret Manager: `pagaqr-database-url`, `pagaqr-pey-api-key`,
  `pagaqr-pey-webhook-secret`, `pagaqr-phone-key`, `pagaqr-cron-secret` y
  `pagaqr-migrator-database-url`. Se crean con
  `gcloud secrets create NOMBRE --data-file=-` y el valor se pega en la
  terminal.
- `apps/demo/cloud-run.env.yaml`, copiado de
  `apps/demo/cloud-run.env.example.yaml`, con `PEY_API_KEY_ID`,
  `PEY_BANK_ACCOUNT_ID`, `PEY_APPROVED_CLABE`, `PAGAQR_STORE_ORIGIN` y
  `PAGAQR_MERCHANT_NAME`. El archivo está ignorado por git.
- Estas variables en la terminal:

```bash
REGION=us-central1 PROYECTO=tu-proyecto SERVICIO=pagaqr-demo
REGISTRO=$REGION-docker.pkg.dev/$PROYECTO/pagaqr TIENDA=https://tu-servicio.run.app
```

**Comandos:**

1. Clonar e instalar:

   ```bash
   git clone https://github.com/pagaqr/pagaqr && cd pagaqr && pnpm install --frozen-lockfile && TAG=$(git rev-parse --short HEAD)
   ```

2. Construir las dos imágenes en Cloud Build:

   ```bash
   gcloud builds submit --project=$PROYECTO --region=$REGION --config=apps/demo/cloudbuild.yaml --substitutions=_REGISTRY=$REGISTRO,_TAG=$TAG .
   ```

3. Preparar el esquema con el rol dueño. El job corre la preparación para una
   base alojada, que no toca el rol de aplicación:

   ```bash
   gcloud run jobs deploy pagaqr-demo-prepare --project=$PROYECTO --region=$REGION --image=$REGISTRO/demo-prepare:$TAG --command=node --args=--conditions=react-server,dev/prepare-database.mjs --set-env-vars=PAGAQR_APPLICATION_ROLE=pagaqr_demo_app --set-secrets=PAGAQR_MIGRATOR_DATABASE_URL=pagaqr-migrator-database-url:latest --execute-now --wait
   ```

4. Desplegar la revisión nueva **sin tráfico**:

   ```bash
   gcloud run deploy $SERVICIO --project=$PROYECTO --region=$REGION --image=$REGISTRO/demo:$TAG --env-vars-file=apps/demo/cloud-run.env.yaml --set-secrets=DATABASE_URL=pagaqr-database-url:latest,PEY_API_KEY=pagaqr-pey-api-key:latest,PEY_WEBHOOK_SECRETS=pagaqr-pey-webhook-secret:latest,PAGAQR_PHONE_KEY_SECRET=pagaqr-phone-key:latest,CRON_SECRET=pagaqr-cron-secret:latest --no-traffic --tag=candidato
   ```

5. Verificar la revisión en su URL propia:

   ```bash
   CANDIDATO=$(gcloud run services describe $SERVICIO --project=$PROYECTO --region=$REGION --format=json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).status.traffic.find(t=>t.tag==="candidato").url))') && node apps/demo/dev/verificar-despliegue.mjs $CANDIDATO --origen $TIENDA --evidencia evidencia.json
   ```

6. Solo si el paso 5 salió en verde, pasarle el tráfico:

   ```bash
   gcloud run services update-traffic $SERVICIO --project=$PROYECTO --region=$REGION --to-tags=candidato=100
   ```

La primera vez se agrega la conciliación, que es un solo comando y se queda
programada: está en la [ficha](adapters/cloud-run.md#conciliación). Sin ella,
un pago cuyo aviso se pierda no se confirma.

**Lo que comprueba el paso 5:** termina con

```text
17 de 17 comprobaciones en verde
```

y sale con código 0. Si alguna sale `FAIL`, el paso 6 no se corre y el
servicio sigue con la revisión anterior.

**Corrida desde un clon limpio:** 2026-12-05, de 19:45 a 19:50 UTC, en
`us-central1`. La revisión candidata pasó 17 de 17, recibió el tráfico y
producción volvió a dar 17 de 17. En una corrida anterior, con una cuenta de
cobro equivocada, la compuerta la detuvo en el paso 5 y producción siguió con
la revisión anterior.

## Netlify

Detalle del destino en su [ficha](adapters/netlify.md).

**Qué necesitas antes:**

- Un sitio de Netlify con la CLI iniciada (`netlify login`).
- La base preparada con el rol dueño. Se usa la misma imagen `demo-prepare`
  que en Cloud Run, o `pnpm -C apps/demo db:prepare` desde una máquina con
  acceso a la base.
- En el contexto **production** del sitio, las variables de la
  [referencia de entorno](env-reference.md): `DATABASE_URL`,
  `PAGAQR_ENVIRONMENT`, `PEY_BASE_URL`, `PEY_API_KEY`, `PEY_API_KEY_ID`,
  `PEY_BANK_ACCOUNT_ID`, `PEY_APPROVED_CLABE`, `PEY_WEBHOOK_SECRETS`,
  `PAGAQR_PHONE_KEY_SECRET`, `PAGAQR_STORE_ORIGIN`, `PAGAQR_MERCHANT_NAME` y
  `CRON_SECRET`. Las secretas, marcadas como secretas.
- La protección de Netlify solo en los *previews*.

**Comandos:**

1. Clonar e instalar:

   ```bash
   git clone https://github.com/pagaqr/pagaqr && cd pagaqr && pnpm install --frozen-lockfile
   ```

2. Vincular el sitio, desde la raíz del repositorio:

   ```bash
   netlify link --id TU_SITIO --filter @pagaqr/demo
   ```

3. Construir con las variables de producción del sitio:

   ```bash
   netlify build --context production --filter @pagaqr/demo
   ```

4. Publicar el servidor y la conciliación juntos:

   ```bash
   cp apps/demo/netlify/functions/pagaqr-cron.mts apps/demo/.netlify/functions-internal/ && netlify deploy --prod --no-build --filter @pagaqr/demo --dir apps/demo/.netlify/static --functions .netlify/functions-internal --skip-functions-cache
   ```

   La CLI resuelve `--dir` desde la raíz y `--functions` desde `apps/demo`.
   `--skip-functions-cache` obliga a subir las funciones de esta construcción.

5. Verificar el sitio publicado:

   ```bash
   node apps/demo/dev/verificar-despliegue.mjs https://TU-SITIO.netlify.app --evidencia evidencia.json
   ```

Si el paso 5 falla, se vuelve al despliegue anterior. Netlify no deja verificar
antes de publicar con la protección de *previews* activa: el
[límite y el comando de regreso](adapters/netlify.md#verificación-y-compuerta)
están en la ficha.

**Lo que comprueba el paso 5:** termina con

```text
17 de 17 comprobaciones en verde
```

El paso 4 sube dos funciones: `___netlify-server-handler` y `pagaqr-cron`.

**Corrida desde un clon limpio:** 2026-12-05. El paso 4 subió las dos
funciones y el verificador dio 15 de 17: las dos que fallan son la CSP de `/` y
de `/carrito`, por el script de la insignia «Powered by Netlify», que Netlify
inyecta en el plan gratuito sin *nonce*. La CSP lo bloquea en el navegador; en
un plan de pago se oculta y el verificador da 17 de 17.

## Express con MySQL, MongoDB o DynamoDB

Levanta en local la [tienda Express de ejemplo](../examples/express/README.md):
las rutas de `pagaqr` montadas con `@pagaqr/express`, el motor que elijas y el
simulador de pey. Sirve para ver la protección completa sin llave real ni
dinero; en un servidor propio se usan la llave de pey y la base del despliegue,
con TLS.

**Qué necesitas antes:**

- Node 26.14.0, pnpm 12.25.1, git, `openssl` y Docker.
- Los puertos 3000 y 3001 libres en `127.0.0.1`, y el del motor: 3306
  (MySQL), 27017 (MongoDB) o 8000 (DynamoDB).

Los secretos son sintéticos: el paso 2 los genera en la terminal. Las
variables son las de la [referencia de entorno](env-reference.md). El motor lo
decide `DATABASE_URL` (`mysql://` o `mongodb://`) o, para DynamoDB,
`DYNAMODB_TABLE`.

**Comandos:** los pasos 1, 2, 5 y 6 son iguales para los tres motores; los
pasos 3 y 4 dependen del motor.

1. Clonar, instalar y construir:

   ```bash
   git clone https://github.com/pagaqr/pagaqr && cd pagaqr && pnpm install --frozen-lockfile && pnpm -C examples/express build
   ```

2. Generar los secretos sintéticos y la configuración de prueba:

   ```bash
   for v in DB_ROOT APP_PASSWORD; do export TIENDA_$v=$(openssl rand -hex 24); done; export PAGAQR_ENVIRONMENT=test PEY_BASE_URL=http://127.0.0.1:3001 PEY_API_KEY=$(openssl rand -hex 24) PEY_API_KEY_ID=01ARZ3NDEKTSV4RRFFQ69G5FAW PEY_BANK_ACCOUNT_ID=01ARZ3NDEKTSV4RRFFQ69G5FAX PEY_APPROVED_CLABE=646180157000000004 PEY_WEBHOOK_SECRETS=whsec_$(openssl rand -base64 32) PAGAQR_PHONE_KEY_SECRET=$(openssl rand -hex 24) CRON_SECRET=$(openssl rand -hex 24) PAGAQR_STORE_ORIGIN=http://127.0.0.1:3000
   ```

3. Levantar la base. Con **MySQL**:

   ```bash
   docker run -d --name tienda-db -p 127.0.0.1:3306:3306 -e MYSQL_ROOT_PASSWORD=$TIENDA_DB_ROOT -e MYSQL_DATABASE=tienda mysql:9.7.4
   ```

   Con **MongoDB**, un *replica set* de un miembro con autenticación:

   ```bash
   docker run -d --name tienda-db -p 127.0.0.1:27017:27017 -e MONGO_INITDB_ROOT_USERNAME=root -e MONGO_INITDB_ROOT_PASSWORD=$TIENDA_DB_ROOT --entrypoint bash mongo:9.0.8 -ec 'openssl rand -base64 48 > /tmp/k; chmod 400 /tmp/k; chown mongodb:mongodb /tmp/k; exec docker-entrypoint.sh mongod --replSet rs0 --bind_ip_all --keyFile /tmp/k' && for i in $(seq 40); do docker exec tienda-db mongosh --quiet -u root -p $TIENDA_DB_ROOT --authenticationDatabase admin --eval 'try { rs.status().ok } catch (e) { rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]}) }' >/dev/null 2>&1 && docker exec tienda-db mongosh --quiet -u root -p $TIENDA_DB_ROOT --authenticationDatabase admin --eval 'quit(db.hello().isWritablePrimary ? 0 : 1)' >/dev/null 2>&1 && break; sleep 2; done
   ```

   Con **DynamoDB**, DynamoDB Local:

   ```bash
   docker run -d --name tienda-db -p 127.0.0.1:8000:8000 amazon/dynamodb-local:3.3.2 -jar DynamoDBLocal.jar -inMemory -sharedDb -disableTelemetry && export AWS_REGION=us-east-1 AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_ENDPOINT_URL_DYNAMODB=http://127.0.0.1:8000 DYNAMODB_TABLE=pagaqr
   ```

4. Preparar el esquema y la cuenta de aplicación con la cuenta dueña. Reintenta
   mientras la base termina de arrancar. Con **MySQL**:

   ```bash
   export DATABASE_URL=mysql://tienda_app:$TIENDA_APP_PASSWORD@127.0.0.1:3306/tienda && PAGAQR_MIGRATOR_DATABASE_URL=mysql://root:$TIENDA_DB_ROOT@127.0.0.1:3306/tienda PAGAQR_APPLICATION_ACCOUNT=tienda_app PAGAQR_APP_PASSWORD=$TIENDA_APP_PASSWORD sh -c 'for i in $(seq 30); do pnpm -s -C examples/express db:prepare 2>/dev/null && exit 0; sleep 3; done; exit 1'
   ```

   Con **MongoDB**:

   ```bash
   export DATABASE_URL="mongodb://tienda_app:$TIENDA_APP_PASSWORD@127.0.0.1:27017/tienda?directConnection=true" && PAGAQR_MIGRATOR_DATABASE_URL="mongodb://root:$TIENDA_DB_ROOT@127.0.0.1:27017/tienda?authSource=admin&directConnection=true" PAGAQR_APPLICATION_ACCOUNT=tienda_app PAGAQR_APP_PASSWORD=$TIENDA_APP_PASSWORD sh -c 'for i in $(seq 30); do pnpm -s -C examples/express db:prepare 2>/dev/null && exit 0; sleep 3; done; exit 1'
   ```

   Con **DynamoDB**:

   ```bash
   sh -c 'for i in $(seq 30); do pnpm -s -C examples/express db:prepare 2>/dev/null && exit 0; sleep 2; done; exit 1'
   ```

5. Arrancar el simulador de pey y la tienda:

   ```bash
   pnpm -C examples/express pey:simulador & pnpm -C examples/express start &
   ```

6. Verificar la tienda:

   ```bash
   node apps/demo/dev/verificar-despliegue.mjs http://127.0.0.1:3000 --api --evidencia evidencia.json
   ```

Para apagarla: `kill %1 %2 && docker rm -f tienda-db`.

**Lo que comprueba el paso 4:** termina con
`Store and payment schema prepared for the application account`.

**Lo que comprueba el paso 6:** termina con

```text
13 de 13 comprobaciones en verde
```

Son las comprobaciones de las otras recetas menos las de páginas, porque la
tienda solo expone su API: `--api` revisa sus cabeceras y lee el pedido en
`/api/store/orders/:id`.

**Corrida desde un clon limpio:** 2026-12-05, revisión `5161bed`, los seis
comandos tal como están escritos, con la rama del PR en el `git clone`:

| Motor | Horario (UTC) | Paso 4 | Paso 6 |
| --- | --- | --- | --- |
| MySQL 9.7.4 | 23:31:44–23:32:11 | esquema preparado | 13 de 13 |
| MongoDB 9.0.8 | 23:32:12–23:32:33 | esquema preparado | 13 de 13 |
| DynamoDB Local 3.3.2 | 23:32:33–23:32:51 | esquema preparado | 13 de 13 |

## Tienda nueva con el instalador MCP

La plantilla Next con PostgreSQL incluye catálogo, carrito, checkout, cronología y el Check de la tienda antes de compilar. Desde tu cliente MCP pide a tu asistente que genere `next-postgres` con `apply_installation_template`. Los comandos se corren en la carpeta `pagaqr-installation` que devuelve el MCP.

Ten a la mano la URL directa del dueño de PostgreSQL con `sslmode=verify-full`, la llave de pey y un token de Vercel limitado al equipo del proyecto.

Con una cuenta real, pey puede tardar hasta 5 días hábiles en activarla. El instalador la registra en su primer paso, así que córrelo con esa anticipación. También te pide cómo y cuándo entregas, y un domicilio y un correo de contacto que tu tienda publica.

1. Inicializa Git si la tienda aún no pertenece a un repositorio.

   ```sh
   git init
   ```

2. Instala las dependencias de la plantilla.

   ```sh
   pnpm install
   ```

3. Publica la tienda en Vercel, aunque los pagos sigan sin configurar. Usa el dominio HTTPS de Production para registrar el aviso de pago en el Portal de pey.

4. Copia el identificador de la llave de esta tienda. El Portal de pey no lo muestra en pantalla ni lo devuelve su API pública. En un navegador de computadora, abre las herramientas de desarrollador en la pestaña **Red** y recarga **API Keys** en el Portal. En la respuesta que lista tus llaves, copia el campo `id` de esta llave: 26 letras y números. No es la llave.

5. La persona corre el instalador en una terminal interactiva y confirma cada paso. Cuando el instalador le pida el identificador de la llave, pega el que copió en el paso anterior.

   ```sh
   npx -y -p @pagaqr/mcp pagaqr-setup
   ```

6. Para revisar el estado, usa el mismo comando en modo de lectura.

   ```sh
   npx -y -p @pagaqr/mcp pagaqr-setup --revisar
   ```

Los paquetes de PagaQR se instalan desde npm. Para probar una revisión que todavía no se publica, instala los cuatro tarballs de esa revisión (`pagaqr`, PostgreSQL, Checkout y Check) en lugar del paso 2. El paso 5 acepta el tarball local del MCP con `npx -y -p ./pagaqr-mcp-<versión>.tgz pagaqr-setup`. Para construir en Vercel, deja accesibles al proyecto las versiones de los paquetes que instala la tienda.

El verificador crea un pedido de diagnóstico y comprueba la salud, las cabeceras y los límites del flujo de pago. Si elegiste modo de prueba, el instalador también te ofrece comprobar un cobro de un centavo desde tu navegador y la app de tu banco. Mantén las credenciales en la terminal cuando se te pidan con entrada oculta.
