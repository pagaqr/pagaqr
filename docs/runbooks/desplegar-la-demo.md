# Desplegar la tienda de demo con pagos

> **Última actualización:** 2026-12-03

La tienda de demo (`apps/demo`) cobra con CoDi a través de pey. Este runbook la
despliega en Vercel con PostgreSQL y la cuenta de prueba de pey. Cuando la
cuenta de producción esté activa, el procedimiento es el mismo con otras
variables.

## Responsables

- **Erasmo** opera Vercel, la base de datos y el Portal de pey: crea la llave
  «PagaQR demo», registra el webhook y carga las variables.
- **La coordinación** verifica el despliegue con las comprobaciones del final.
- **Los secretos nunca pasan por un chat** ni por un mensaje. Se generan y se
  cargan directo en Vercel, marcados como sensibles.

## Requisitos

| Qué | Por qué |
| --- | --- |
| Plan Vercel **Pro** | El trabajo programado corre cada minuto. El plan Hobby solo lo permite una vez al día |
| Una base PostgreSQL, por ejemplo Neon | La tienda usa la misma base para preparar el esquema con el dueño y operar con un rol limitado |
| La llave «PagaQR demo» de pey y su identificador | Es una llave distinta de la de la sonda de captura |

**La conexión a la base es directa,** no por el *pooler*. Usa `sslmode=verify-full`.
- Cada instancia abre como máximo dos pools de cinco conexiones: uno para los pedidos y otro para los pagos.
- Cada consulta espera como máximo 10 s, y cada candado, 5 s.

## Variables

Se cargan en Vercel solo en el entorno **Production**. Las marcadas como secretas van como *Sensitive*.

| Variable | Valor | Secreta |
| --- | --- | --- |
| `DATABASE_URL` | La conexión directa del rol de aplicación, `postgres://…?sslmode=verify-full` | Sí |
| `PAGAQR_ENVIRONMENT` | `test` con la cuenta de prueba; `production` con la cuenta productiva | No |
| `PEY_BASE_URL` | `https://api.pey.mx`. En `production` no admite otra | No |
| `PEY_API_KEY` | La llave «PagaQR demo» | Sí |
| `PEY_API_KEY_ID` | El identificador que el Portal asignó a esa llave | No |
| `PEY_BANK_ACCOUNT_ID` | El identificador de la cuenta de cobro | No |
| `PEY_APPROVED_CLABE` | La CLABE aprobada de esa cuenta, 18 dígitos | No |
| `PEY_WEBHOOK_SECRETS` | El secreto `whsec_…` del webhook. Al rotarlo, los dos separados por coma mientras dura el cambio | Sí |
| `PAGAQR_PHONE_KEY_SECRET` | Al menos 32 bytes aleatorios: `openssl rand -base64 48` | Sí |
| `PAGAQR_STORE_ORIGIN` | El origen canónico de la tienda, sin ruta ni barra final, por ejemplo `https://demo.pagaqr.mx` | No |
| `PAGAQR_MERCHANT_NAME` | La razón social que el comprador ve como «Pagarás a» | No |
| `PAGAQR_DELIVERY_TERMS` | Solo en `production`: cómo y cuándo entrega el comercio. La demo corre en `test` y no la lleva | No |
| `CRON_SECRET` | Al menos 32 bytes aleatorios: `openssl rand -hex 32`. Vercel Cron lo envía como `Authorization: Bearer` | Sí |

**Si falta o es inválida una variable,** las rutas del pago responden `503` y
el log dice cuál es (`payments_unavailable`), nunca su valor. La tienda sigue
mostrando su catálogo.

## Despliegue

1. **Proyecto de Vercel** sobre el repositorio:
   - directorio raíz `apps/demo`;
   - Node 26;
   - instalación con `pnpm install --frozen-lockfile` desde la raíz del repositorio;
   - build `pnpm run build`, que compila el SDK y luego la tienda.
     Antes de `next build` corre `pagaqr-check env`: en un preview o un
     despliegue de desarrollo de Vercel, una llave de pey que no apunta al
     simulador detiene la build y nombra la variable, nunca su valor;
   - **Automatically expose System Environment Variables** activado, y es
     obligatorio: con `VERCEL=1`, `pagaqr-check env` decide por `VERCEL_ENV` y
     detiene un preview con llave. Sin esas variables ya no reconoce la build
     como de Vercel: la detiene solo si `CI` es verdadero, y si no, responde «no
     aplica» y el preview queda sin protección;
   - que la build pueda leer el workspace fuera de `apps/demo` (el SDK y Check
     se compilan desde ahí).
2. **Prepara la base** desde una terminal del operador. Usa la misma rama,
   base y versión que desplegarás. Crea un rol de aplicación restringido y
   prepara el esquema con el rol dueño. Usa una URL directa con
   `sslmode=verify-full`, incluso si `PAGAQR_ENVIRONMENT=test` en Vercel.

   ```powershell
   $env:PAGAQR_MIGRATOR_DATABASE_URL = Read-Host -MaskInput 'URL del dueño'
   $env:PAGAQR_APPLICATION_ROLE = 'pagaqr_demo_app'
   try {
     pnpm --filter pagaqr --filter @pagaqr/postgres build
     if ($LASTEXITCODE -ne 0) { throw 'Falló el build' }
     pnpm -C apps/demo db:prepare
     if ($LASTEXITCODE -ne 0) { throw 'Falló la preparación de base' }
   } finally {
     Remove-Item Env:PAGAQR_MIGRATOR_DATABASE_URL, Env:PAGAQR_APPLICATION_ROLE
   }
   ```

   Espera `Store and payment schema prepared for the application role`.
   Carga en Vercel `DATABASE_URL` del rol de aplicación y las demás
   variables de Production. Conserva la URL del dueño en el gestor usado
   por la preparación local (`apps/demo/dev/prepare-database.mjs:6`).
3. **Despliega.** `vercel.json` registra el trabajo programado
   `/api/pagaqr/cron` cada minuto.
4. **El webhook en el Portal de pey,** para la llave «PagaQR demo»:
   - la URL es el origen canónico más `/api/pagaqr/webhooks/pey`;
   - copia el secreto que muestra el Portal a `PEY_WEBHOOK_SECRETS` y vuelve a desplegar.
5. **Comprueba el arranque.** La aplicación exige esquema preparado y
   permisos efectivos restringidos. Revisa `database_schema_unprepared` y
   `database_role_overprivileged` antes de habilitar pagos
   (`apps/demo/src/store/database-role.ts:10`).

## Promoción atada al SHA verificado

Vercel retiene cada despliegue de Production hasta que pasan sus
*Deployment Checks*. El de este repositorio es `deploy-verify`
([el workflow](../../.github/workflows/deploy-verify.yml)): corre cuando Vercel
avisa que el despliegue está listo (`vercel.deployment.ready`) y comprueba dos
cosas. El verificador es siempre el de la rama por defecto: el SHA desplegado
es un dato y no decide cómo se le juzga. Qué despliegue es, y su URL, los dice
la API de Vercel por el id del despliegue: proyecto, commit, ambiente y estado
listo. El evento solo lo señala.

- **El gate del CI del SHA desplegado:** la corrida más reciente de `ci.yml`
  para ese SHA, terminada y con su job `pagaqr-ci-required` en verde. Los
  pushes ejecutan el gate por SHA. Si Vercel se adelanta, el estado permanece
  pendiente hasta diez minutos para que termine ese mismo CI. Una ejecución
  terminada en rojo bloquea de inmediato. Para repetir el CI de un SHA que sigue
  siendo la punta de `main`, ejecuta `gh workflow run ci.yml --ref main` antes de
  repetir el despliegue.
- **La superficie del despliegue,** sin credenciales:
  - la CSP con *nonce* y sin `'unsafe-inline'`, `nosniff`, `Referrer-Policy` y HSTS;
  - `/vista-de-pago` en `404`;
  - `405` con `Allow: POST` en el cobro con un método inválido;
  - en Production, `401` en el cron sin secreto y `404` para un pedido inexistente, con el SDK iniciado;
  - en preview, `503 unavailable` con `no-store` en el cron y el estado del pedido.
    El verificador coteja sus credenciales conocidas en encabezados y cuerpos.
    `pagaqr-check env` comprueba las credenciales de pey antes de la build.

El resultado queda como estado del commit,
`pagaqr-deploy-verify (<proyecto> - <ambiente>)`: `pending` al empezar y
`success` solo si la verificación terminó con éxito. El preview exitoso indica
«Preview verificado · pagos sin configurar». Cancelada u omitida, queda en `failure`.

**Configuración, una sola vez:**

1. **Variables del repositorio en GitHub** (*Settings → Secrets and variables
   → Actions → Variables*): `PAGAQR_DEMO_VERCEL_PROJECT` con el nombre del
   proyecto de Vercel de la demo, y `PAGAQR_PROBE_VERCEL_PROJECT` con el de la
   sonda. Un despliegue de otro proyecto falla. Si los proyectos viven en un
   equipo de Vercel, `VERCEL_TEAM_ID` con su id.
2. **Un token de Vercel de solo lectura** para consultar despliegues, como el
   secreto de Actions `VERCEL_TOKEN`, limitado al equipo de los proyectos. Sin
   él, `deploy-verify` falla: no puede confirmar qué despliegue es. Activa
   el transporte de eventos desde Vercel si el token solo permite leer.
3. **Si un proyecto tiene Deployment Protection,** crea en ese proyecto el
   secreto *Protection Bypass for Automation* y cárgalo en GitHub como
   `VERCEL_DEMO_BYPASS_SECRET` o `VERCEL_PROBE_BYPASS_SECRET`. Cada uno solo
   viaja a la URL que Vercel confirmó para su proyecto.
4. **En Vercel** (*Settings → Deployment Checks*), agrega como requerido el
   estado que deja la primera corrida de `deploy-verify`:
   `pagaqr-deploy-verify (<proyecto> - production)`. Requiere
   *auto-assign custom production domains* activado. Dos despliegues del mismo
   SHA en el mismo proyecto comparten ese estado: el último que se verifica lo
   escribe ([R-87](../residuos-de-auditoria.md)).

**La demostración, una sola vez, para el rastro:**

1. Una rama con una aserción en rojo: su CI queda en rojo. Despliega ese SHA a
   Production: Vercel lo deja sin promover, y `deploy-verify` dice «no está en
   verde».
2. El SHA de `main` con su CI en verde: Vercel lo promueve solo.
3. Guarda las dos URLs de las corridas de `deploy-verify` y del despliegue en
   el rastro de la entrega.

**Force Promote** en Vercel se salta los checks. Solo se usa para volver a un
despliegue anterior ya verificado.

## Comprobaciones posteriores

La coordinación las corre al terminar.
- Con `curl`, en las tres primeras.
- Con la tienda abierta en un navegador, en las demás.

| Comprobación | Resultado esperado |
| --- | --- |
| `curl -sI https://<origen>/` | `200`, `Content-Security-Policy` con `'nonce-…'` y `'strict-dynamic'`, `Referrer-Policy: same-origin` y `Strict-Transport-Security` |
| `curl -s -o /dev/null -w "%{http_code}" https://<origen>/api/pagaqr/cron` | `401`, sin el secreto |
| `curl -s -H "Authorization: Bearer $CRON_SECRET" https://<origen>/api/pagaqr/cron` | `200` con `{"confirmed":…,"incidents":…,"fulfilled":…}` |
| Crear un pedido y abrir su página en el mismo navegador | La página del pedido |
| Abrir la misma URL en una ventana privada | El mismo `404` que un pedido inexistente |
| Pagar con QR desde la app de un banco | La página pasa a «Pagado» en segundos, por el aviso o, a más tardar, por el trabajo programado |
| Logs de Vercel tras el pago | Ninguna llave, secreto, CLABE ni celular. Solo los eventos de la lista del logger |

## Si algo sale mal

- **`503` en las rutas del pago:** busca `payments_unavailable` en el log. Sus
  `codes` dicen qué variable falta o qué violación encontró el arranque del SDK
  (`gateway_credential_mismatch`, `store_account_mismatch`…). El arranque se
  reintenta solo cada 5 s.
- **El pago no se confirma:**
  - revisa en el Portal que el webhook apunte a la URL canónica;
  - revisa que el secreto coincida;
  - el trabajo programado lo recupera de todos modos al minuto siguiente.
- **Volver atrás:** «Promote» del despliegue anterior en Vercel, ya verificado
  por `deploy-verify`. La base no se toca, porque las migraciones solo agregan.
- **`deploy-verify` en rojo:** su log dice qué comprobación falló. «El CI no
  corrió para este SHA» se resuelve con `gh workflow run ci.yml --ref main` y
  otro despliegue.

## Otros destinos

La tienda no depende de Vercel. En cualquier otro destino:
- se configuran las mismas variables;
- un programador llama `GET /api/pagaqr/cron` cada minuto con `Authorization: Bearer <CRON_SECRET>`.

El operador habilita los eventos de la demo y la sonda en Vercel. Si el
`VERCEL_TOKEN` tiene permiso de escritura sobre los dos proyectos y la rama
predeterminada ya trae el workflow, puede solicitar el ajuste con
`gh api repos/pagaqr/pagaqr/dispatches -f event_type=pagaqr.vercel.configure`.
El job consulta el estado antes de enviar `PATCH`
(`tools/vercel-settings.ts:64`). Con un token de lectura, la activación
corresponde al operador en el panel. La selección de Deployment Checks
queda en Vercel. El monitor separado revisa por GET el documento de la producción activa cada seis horas y abre un issue si falla. Los dos flujos conservan permisos propios y el monitor no decide la promoción.
