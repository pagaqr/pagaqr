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
