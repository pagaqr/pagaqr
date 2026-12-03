# Campaña supervisada de captura de pey

> **Última actualización:** 2026-12-02

La sonda registra temporalmente avisos firmados para conocer su formato en una
campaña de cobros supervisados. El receptor cifra antes de escribir. Jorge
revisa la fixture redactada fuera de línea. El despliegue se opera en un
proyecto independiente de la tienda.

## Responsables y reloj

- **Erasmo** controla pey, Vercel y Neon. Envía el
  [aviso simplificado](aviso-privacidad-captura-pey.md), registra cada «Acepto» y
  programa la apertura y el corte en UTC con Jorge. Conserva evidencia del
  consentimiento en un espacio restringido, separado de los avisos y del repo.
- **Jorge** genera y custodia el par RSA exclusivo de la campaña. Descifra y
  revisa en una máquina sin conexión. Autoriza la fixture y registra la hora de
  destrucción de la llave.
- La campaña termina al aprobar la fixture o al vencer la ventana, lo que
  suceda primero. Configura el corte con un margen operativo antes del máximo
  de 24 horas, por ejemplo a las 23 h 50 min desde la apertura. Acuerden quién
  atiende la alarma de corte y confirma la purga aunque falle el programador.

## Antes del despliegue

1. Jorge genera el par en un volumen cifrado exclusivo, desconectado y fuera de
   carpetas sincronizadas o respaldos. Guarda la privada en ese volumen y
   entrega a Erasmo solo el PEM público. Usa un par nuevo para cada campaña.

   ```text
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out captura-privada.pem
   openssl pkey -in captura-privada.pem -pubout -out captura-publica.pem
   ```

2. Erasmo crea un proyecto Neon dedicado, la base `pagaqr_capture` y un rol
   operador con permiso para migrar y abrir la campaña. Obtiene en **Connect**
   una conexión directa, sin el sufijo `-pooler`, con `sslmode=verify-full`.
   El rol operador se usa en la máquina que prepara la campaña. [Conectar una aplicación a Neon](https://neon.com/docs/connect/connect-from-any-app).
3. Desde la raíz del workspace, compila la herramienta. Carga la conexión
   operadora en una variable de **esta sesión**, sin escribirla en la orden, en
   el historial ni en un archivo del repo. En el ejemplo, sustituye el ID y
   ambas fechas UTC por los acordados antes de ejecutar.

   ```powershell
   pnpm --filter @pagaqr/pey-capture build
   $env:CAPTURE_ADMIN_DATABASE_URL = Read-Host -MaskInput 'Conexion operadora de Neon'
   node tools/pey-capture/dist/operator.js migrate
   node tools/pey-capture/dist/operator.js open ID_CAMPANA INICIO_UTC_Z CORTE_UTC_Z
   ```

4. Crea con SQL un rol de ingesta separado del operador y fija su contraseña
   mediante el aviso interactivo `\password capture_ingest` de `psql`. Usa una
   contraseña aleatoria. En la base dedicada, otorga el alcance siguiente.
   Elige ese rol al obtener la conexión directa TLS de Vercel.

   ```sql
   CREATE ROLE capture_ingest LOGIN;
   GRANT CONNECT ON DATABASE pagaqr_capture TO capture_ingest;
   GRANT USAGE ON SCHEMA public TO capture_ingest;
   GRANT SELECT ON capture_campaigns TO capture_ingest;
   GRANT UPDATE (closed_at) ON capture_campaigns TO capture_ingest;
   GRANT SELECT, INSERT, UPDATE, DELETE ON capture_notices TO capture_ingest;
   GRANT INSERT ON capture_deliveries TO capture_ingest;
   GRANT USAGE ON SEQUENCE capture_deliveries_id_seq TO capture_ingest;
   ```

## Vercel y pey

1. Erasmo crea un proyecto **Vercel Pro** exclusivo para la captura. Selecciona
   el repositorio de PagaQR, `tools/pey-capture` como **Root Directory**, el
   preset **Other**, Node 26 y la rama de producción que coordinación integró.
   Habilita que el build vea el workspace y su lockfile fuera del subdirectorio.
   Conserva el comando de instalación automático con Corepack y el
   `packageManager` fijado por el workspace. Verifica `pnpm 12.25.1` en el
   build. En **Ignored Build Step** selecciona **Only build production** y
   activa **Automatically expose System Environment Variables** para
   `VERCEL_ENV`. La misma selección queda versionada en `vercel.json` con
   `ignoreCommand`. Registra el SHA y el ID de despliegue Production.
   El código exige el dominio estable de Production para el
   receptor y el cron. [Node y manejadores Fetch](https://vercel.com/docs/functions/runtimes/node-js) · [Configuración del proyecto](https://vercel.com/docs/project-configuration/project-settings) · [Corepack en Vercel](https://vercel.com/docs/builds/configure-a-build#corepack).
2. Elige un dominio de producción fijo. Antes de configurar el webhook,
   verifica que pey pueda llegar a `/api/pey-capture` en ese dominio sin un
   desafío interactivo. La autenticación de la ruta la da la firma de pey.
3. En **Settings → Environment Variables**, aplica cada variable al ambiente
   **Production** de ese proyecto. Selecciona **Secret** para credenciales.
   [Tipos de variables de Vercel](https://vercel.com/changelog/environment-variables-now-use-config-and-secret-types).

   | Variable | Tipo | Valor |
   | --- | --- | --- |
   | `DATABASE_URL` | Secret | Conexión directa del rol de ingesta de Neon con un solo `sslmode=verify-full` |
   | `PEY_WEBHOOK_SECRET` | Secret | Valor `whsec_` del webhook exclusivo de la campaña |
   | `CAPTURE_FINGERPRINT_KEY` | Secret | 32 bytes aleatorios como 64 caracteres hexadecimales. Se mantienen durante la campaña |
   | `CRON_SECRET` | Secret | Otro secreto aleatorio independiente de al menos 32 caracteres |
   | `CAPTURE_PUBLIC_KEY_PEM` | Config | Contenido SPKI completo de `captura-publica.pem`, incluidas sus líneas BEGIN y END |
   | `CAPTURE_CAMPAIGN_ID` | Config | El mismo `ID_CAMPANA` abierto en Neon |
   | `CAPTURE_PUBLIC_HOST` | Config | Dominio estable de Production, en minúsculas y sin esquema ni ruta |
   | `ENABLE_EXPERIMENTAL_COREPACK` | Config | `1`, para usar la versión de pnpm del workspace al instalar |
   | `PEY_PREVIOUS_WEBHOOK_SECRET` | Secret | Variable opcional para el secreto anterior durante una rotación |
   | `PEY_PREVIOUS_SECRET_UNTIL` | Config | Variable opcional para el corte del secreto anterior, en UTC y con sufijo `Z` |

   Genera ambos valores aleatorios directamente en el gestor de contraseñas,
   con 64 caracteres hexadecimales independientes. Mantén la llave privada y
   la conexión operadora bajo custodia local.
4. En el portal de pey, Erasmo crea una llave dedicada a la prueba supervisada
   y registra `https://DOMINIO/api/pey-capture`. Erasmo copia personalmente
   el `whsec_` del portal a la variable **Secret** de Vercel. Activa el
   despliegue Production con el conjunto de variables y confirma el nombre de
   dominio. Avisa a pey que Jorge participa en la operación de credenciales.
   Haz el primer cobro de $0.01 solo tras confirmar los consentimientos, la
   ventana y la disponibilidad del receptor.
5. En **Schedules**, comprueba que `/api/capture-purge` recibe el cron
   cada minuto y devuelve 204 durante la campaña. El cron no lleva datos del
   aviso. Ante un 503, usa el cierre local descrito abajo y revisa la conexión.
   [Protección del cron](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs#securing-cron-jobs) · [Frecuencia por plan](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing).

### Comprobar el despliegue antes de cobrar

`deploy-verify` comprueba el candidato antes de promoverlo: en su URL generada,
las tres rutas responden `404`, porque la sonda solo atiende su dominio estable.
Lo que sigue se comprueba en el dominio estable, ya promovido.

En Production, desde un equipo autorizado ejecuta estas peticiones sin
cuerpo de aviso, firma ni credenciales.

```powershell
curl.exe -i https://DOMINIO/api/pey-capture
curl.exe -i -X POST https://DOMINIO/api/pey-capture
curl.exe -i https://DOMINIO/api/capture-purge
```

Las respuestas esperadas son `405` con `Allow: POST`, `401` y `401`,
respectivamente. Comprueba `Cache-Control: no-store`. Si existe una URL
Preview anterior del proyecto, la ruta de captura debe quedar cerrada
(`503` o `404`), sin las variables de Production. En **Schedules**,
registra el `204` del cron con su hora UTC. Solo después habilita los
cobros supervisados.

### Rotar el secreto

Al rotar desde pey, el cambio de firma es inmediato. Erasmo configura el nuevo
`whsec_` como activo, agrega el anterior como Secret y fija el corte UTC de la
transición a un máximo de cinco minutos desde la rotación. Promueve un
despliegue nuevo cuanto antes. Durante esa ventana se puede recibir una firma
del activo o una del anterior. A partir del corte solo vale la del activo.
Retira ambas variables del anterior y confirma otro despliegue. Conserva la
llave de huellas durante la rotación y evita volver a un despliegue con
credenciales antiguas.

## Exportar, redactar y cerrar

1. El operador identifica el `webhook-id` autenticado en la salida mínima del
   receptor. Exporta el sobre cifrado a un archivo nuevo, dentro de la ventana.
   Guarda el sobre fuera del repo. Transfiere a la máquina offline únicamente
   ese sobre y el build de la herramienta previamente verificado.

   ```powershell
   node tools/pey-capture/dist/operator.js export ID_CAMPANA WEBHOOK_ID RUTA_SOBRE_CIFRADO
   ```

2. Jorge abre el volumen de custodia sin conexión. Ejecuta el redactor con el
   sobre, el PEM privado y una nueva ruta de salida. Usa un volumen cifrado
   con soporte para enlaces físicos, como NTFS, para la publicación
   atómica. La herramienta procesa el original en memoria y valida el corte
   autenticado dentro del sobre. Revisa tipos, literales de montos y el carácter
   sintético de cada identificador en la salida. Un campo desconocido o una
   llave inválida detienen la exportación. En ese caso clasifica el formato en
   custodia, o cierra la campaña sin publicar fixture.

   ```powershell
   node tools/pey-capture/dist/redact-cli.js RUTA_SOBRE_CIFRADO RUTA_PEM_PRIVADO RUTA_FIXTURE_JSON
   ```

3. Al aprobar, Erasmo cierra y purga, y Jorge destruye la llave. Al vencer,
   el receptor y la exportación rechazan el acceso en la fecha de corte, y
   el cron ejecuta la purga. En el corte Erasmo verifica el resultado con el
   mismo comando usando `expired`. Si un servicio se cae, Jorge destruye la
   llave a la hora acordada y Erasmo reintenta la purga hasta que se confirme.

   ```powershell
   node tools/pey-capture/dist/operator.js purge ID_CAMPANA approved
   # En el corte sin aprobacion, usa expired en lugar de approved.
   ```

4. Confirma que la orden escribe `closed` y devuelve 0. Revisa en Neon que
   haya cero sobres y cero entregas de la campaña y que su fila esté cerrada.
   Elimina las copias de exportación cifrada y retira el webhook y sus
   credenciales de Production. El historial de Neon puede conservar copias
   cifradas hasta el límite de recuperación del servicio. La destrucción de
   la llave privada de la campaña impide abrirlas.
5. Jorge verifica que no haya copias de la llave privada. Destruye el medio
   o la clave del volumen cifrado exclusivo con el método de su custodio.
   Cierra la sesión de ese volumen y registra en el acta la hora, quién hizo
   el cierre, el ID de campaña y la huella de la fixture aprobada. Esa acta
   contiene el resultado de la purga y excluye datos de pagos, secretos,
   copias de llaves y firmas. Publica solo la fixture redactada y vuelve a
   firmarla en pruebas con un secreto sintético.

## Comprobantes de cierre

En la base dedicada, abre `psql` con el rol operador y comprueba el corte
para el ID de la campaña. Espera una fila `t | 0 | 0`.

```sql
\set campaign 'ID_CAMPANA'
SELECT c.closed_at IS NOT NULL AS closed,
       (SELECT count(*) FROM capture_notices n WHERE n.campaign_id = c.campaign_id) AS notices,
       (SELECT count(*) FROM capture_deliveries d WHERE d.campaign_id = c.campaign_id) AS deliveries
FROM capture_campaigns c WHERE c.campaign_id = :'campaign';
```

Registra el SHA de Production, su despliegue, fecha UTC y quien operó el
corte. Adjunta la salida `closed`, el resultado de los tres conteos, el
retiro del webhook y la constancia de destrucción. Jorge asienta custodio,
método, hora UTC y huella de la fixture. El comprobante de consentimiento
se mantiene en su custodia restringida.

Ante una exposición, detén la campaña y la recepción. Erasmo y Jorge
avisan a las personas titulares y notifican a Koshi, proveedor de pey,
dentro de 24 horas según el protocolo de la campaña. Adjunta al registro
solo datos mínimos del incidente.
