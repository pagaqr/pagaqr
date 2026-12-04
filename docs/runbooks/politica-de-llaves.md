# Custodia, rotación y revocación de secretos

| Material | Criticidad, custodio y rotación |
| --- | --- |
| Llave de pey | Crítica. La tienda limita el alcance a su cuenta y al servidor. Revoca en el portal y sustituye con su id. Verifica cuenta y CLABE autorizadas antes de reanudar. |
| `PEY_WEBHOOK_SECRETS` | Crítica. Operadores de pey y del receptor. Para el cambio ordinario coordina vigencia, prueba el nuevo y retira el anterior al terminar. La integración admite una lista (`packages/pagaqr/src/adapters/fetch/index.ts:46`). |
| `PAGAQR_PHONE_KEY_SECRET` | Alta. Operador de la tienda. Coordina la sustitución del HMAC con la ventana efectiva del cupo. Suspende temporalmente el envío si el cambio pierde continuidad del límite. |
| `CRON_SECRET` | Alta. Operador del programador y del receptor interno. Cambia ambos extremos y valida que la anterior ya no autoriza (`apps/demo/src/app/api/pagaqr/cron/route.ts:10`). |
| Par RSA de sonda | Crítica. Custodio designado conforme al [runbook de campaña](campana-captura-pey.md). Restringe la llave privada a su custodio y registra su destrucción. |

Los custodios guardan material por entorno en el gestor de secretos, con
mínimo acceso. Limita secretos compartidos a emisor y receptor y llaves
privadas al titular. Registra alta, expiración, responsable, lugar, alcance
y rotación sin valores. Revisa mensualmente y programa rotación de llaves
operativas cada 90 días o antes por vencimiento, cambio de custodio,
incidente o exigencia del proveedor. Usa vencimiento del emisor si existe y
un recordatorio de revocación y sustitución donde sea manual.

## Compromiso y baja

Revoca inmediatamente en el origen. Si se compromete un secreto del aviso,
retíralo de `PEY_WEBHOOK_SECRETS`, redespliega de inmediato todas las
instancias afectadas y solicita otro a pey. Verifica aceptación del nuevo y
rechazo del revocado con datos sintéticos. Concilia el intervalo sin avisos
con el proveedor. La superposición se reserva para rotación ordinaria.

Al terminar con un proveedor, desregistra el destino, revoca llaves, sesiones
y accesos, retira variables y acuerda entrega o supresión de datos. Conserva
constancia y reconcilia cobros pendientes. Si hubo exposición en Git, revoca
primero. Coordinación delimita ramas, tags, copias, artefactos y caches con los
dueños y ejecuta saneamiento autorizado de la historia. Comprueba referencias
accesibles, coordina clones y solicita al alojamiento retirar vistas
persistentes cuando aplique.

## Inventario criptográfico

Registra algoritmo, versión, tamaño, biblioteca, certificado, fecha de
expiración, datos protegidos, uso permitido y custodio. Incluye HMAC de aviso
y celular, TLS, cifrado de la sonda y huellas de evidencia. Al cambiar
algoritmo, documenta interoperabilidad, transición acotada, verificación del
original y recifrado de material recuperable. Retira el anterior cuando se
verifique la operación nueva.

En una cuenta de pruebas, el receptor debe aceptar un aviso nuevo válido y
responder `401` a uno firmado solo con un secreto retirado.

## Material criptográfico de referencia

| Material o medio | Algoritmo y finalidad | Custodio y límite |
| --- | --- | --- |
| Secreto firmado del aviso | HMAC-SHA256 de Standard Webhooks sobre el aviso original (`packages/pagaqr/src/adapters/fetch/index.ts:24`). | pey y receptor. No se reutiliza para otros orígenes o ambientes. |
| Huellas de celular y sesión de envío | HMAC-SHA256 para cupo por celular y observaciones de sesión (`packages/pagaqr/src/app/create-pagaqr.ts:69` y `packages/postgres/src/route-stores.ts:96`). | Tienda. La huella del teléfono sigue siendo vinculable y tiene retención operativa. |
| Sesión de comprador y Bearer de cron | SHA-256 para la comparación de cada credencial con su valor esperado (`apps/demo/src/store/buyer-session.ts:21` y `apps/demo/src/pagaqr/cron.ts:14`). | Tienda. Los dos usos tienen fuentes distintas y permanecen bajo control del servidor. |
| Huellas de identificadores de log y del expediente | SHA-256 para minimizar referencias permitidas y verificar integridad (`packages/pagaqr/src/adapters/logger/index.ts:35` y `packages/postgres/src/order-evidence.ts:52`). | Tienda. No ofrece confidencialidad del archivo original ni firma avanzada. |
| Cifrado y derivaciones de la sonda | Par RSA y cifrado autenticado del aviso. HMAC-SHA256 de la huella de captura. | Custodia aislada, solo campaña autorizada. [Campaña](campana-captura-pey.md). |
| TLS de hosting, pey y PostgreSQL | Certificados de los operadores. La demo requiere validación de certificado y nombre para Postgres (`apps/demo/src/store/database-profile.ts:40`). | El operador acredita CA, vigencia, entorno y alerta de renovación. |
| Firma de paquete y procedencia | Identidad OIDC del publicador, firma y atestación verificadas en el registro. | GitHub y npm. Verifica identidad, flujo, SHA y artefacto. [Publicación](publicar-paquetes.md#verificar-y-completar-una-versión). |

Conserva el inventario efectivo de certificados, llaves y expiraciones en
los gestores de cada entorno. Actualiza cada fila cuando cambie el algoritmo,
custodio, certificado o biblioteca de referencia.
