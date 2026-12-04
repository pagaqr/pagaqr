# Inventario de datos de la integración

## Base de la tienda

Clasifica como **restringidos** secretos, cuerpo crudo y QR, y como
**confidenciales** montos, huellas y referencias vinculables. Las referencias
de pedido, intento, aviso, transacción y las huellas son datos personales si
pueden asociarse al titular. Una huella con llave sigue siendo vinculable.
Los códigos y contadores agregados sin identificador se tratan como internos.
[LFPDPPP, art. 2, fr. V y Reglamento, arts. 60, párr. 1, frs. I–II, párr. 2,
fr. III, y 61, frs. I y IX](responsabilidad-compartida.md#textos-de-referencia).

| Tabla | Campos | Protección y referencia |
| --- | --- | --- |
| `pagaqr_attempts` | `attempt_id`, `order_id`, `order_version`, `amount`, `channel`, `state`, `charge_id`, `expires_at`, `cancelled`, `created_at`, `phone_key` | Confidencial. Un intento activo por pedido, ciclo acotado, huella para el cupo (`packages/postgres/migrations/001_initial.sql:4`, `packages/postgres/migrations/002_lifecycle.sql:8`). |
| `pagaqr_events` | `event_id`, `received_at`, `receipt_sha256` | Confidencial. Deduplica el evento y vincula el asiento a la huella del recibo autenticado. La persistencia toma la huella de la constancia y guarda `NULL` en asientos históricos sin vínculo acreditado. Conserva el vínculo con la evidencia [según su finalidad](#plazos-por-finalidad). El cuerpo crudo queda fuera de este almacenamiento. [Migración 010](../../packages/postgres/migrations/010_link_notice_evidence.sql) · [Escritura del evento](../../packages/postgres/src/persistence.ts). |
| `pagaqr_confirmations` | `order_id`, `attempt_id`, `transaction_id`, `amount`, `confirmed_at` | Confidencial. Unicidad de pedido y transacción (`packages/postgres/migrations/001_initial.sql:28`). |
| `pagaqr_incidents` | `incident_id`, `attempt_id`, `transaction_id`, `reason`, `recorded_at` | Confidencial. Historial e índice de una incidencia por transacción (`packages/postgres/migrations/001_initial.sql:37`, `packages/postgres/migrations/007_incident_worklist.sql:11`). |
| `pagaqr_fulfillments` | `order_id`, `transaction_id`, `amount`, `created_at`, `taken_at`, `lease_until`, `acknowledged_at` | Confidencial. Acuse durable y concesión temporal (`packages/postgres/migrations/002_lifecycle.sql:19`, `packages/postgres/migrations/004_fulfillment_lease.sql:4`). |
| `pagaqr_qr_material` | `order_id`, `charge_id`, `payload`, `image`, `expires_at` | Restringido. La imagen codificada es sensible. Acceso por pedido y caducidad (`packages/postgres/migrations/006_shared_route_stores.sql:5`, `packages/pagaqr/src/adapters/fetch/routes.ts:230`). |
| `pagaqr_session_phones` | `session_key`, `phone_key`, `observed_at` | Confidencial. Huellas con llave y registros de uso temporal (`packages/postgres/migrations/006_shared_route_stores.sql:13`, `packages/postgres/src/route-stores.ts:89`). |
| `pagaqr_incident_resolutions` | `incident_id`, `resolved_at` | Confidencial. Resolución separada del historial original (`packages/postgres/migrations/007_incident_worklist.sql:6`). |
| `pagaqr_order_timeline` | `entry_id`, `order_id`, `occurred_at`, `kind`, `channel`, `amount`, `order_version`, `reason` | Confidencial. Lectura autorizada y esquema cerrado (`packages/postgres/migrations/008_order_timeline.sql:2`). |

Las antiguas tablas `pagaqr_push_counters` y `pagaqr_store_counters` quedan
retiradas por `packages/postgres/migrations/005_sliding_limits.sql:9`. Para los
metadatos de evidencia del aviso consulta el
[expediente](conservacion-y-expediente.md#recepción-y-evidencia).

## Tránsito, copias y operadores

| Ubicación | Datos y controles |
| --- | --- |
| Servidor y proveedor | El número se usa en memoria y se envía a pey para push (`packages/pagaqr/src/adapters/pey/index.ts:224`). El receptor verifica bytes crudos (`packages/pagaqr/src/adapters/fetch/index.ts:22`). Usa TLS, separa credenciales y controla acceso a memoria, volcados y trazas. |
| Logs | Usa lista permitida por evento (`packages/pagaqr/src/adapters/logger/index.ts:92`). Clasifica las referencias y motivos vinculables como confidenciales. La tienda controla IP y contexto por separado, con acceso y plazo limitados. |
| Base, exportaciones y respaldos | Cifra, limita roles, audita accesos y verifica integridad. Separa dueño de esquema de la aplicación (`packages/postgres/src/roles.ts:14`), con inserción y lectura para el rastro. Los respaldos heredan la clasificación y el bloqueo aplicable. |
| Gestor de secretos | Acceso restringido al operador y al runtime correspondiente. Aplica [rotación y revocación](../runbooks/politica-de-llaves.md). |
| Sonda de contrato | Captura excepcional con cifrado y custodia separada. Aplica el [runbook de campaña](../runbooks/campana-captura-pey.md). |

El responsable mantiene por conjunto el sistema y medio de almacenamiento,
finalidad, personas con acceso, destinatarios, cifrado, retención, bloqueo y
verificación. Revisa al cambiar el esquema, la finalidad o el proveedor.
Ejecuta `purgeExpiredPhoneData` con el rol de mantenimiento al vencer las
ventanas efectivas para huellas y sesiones, y al vencer el material QR
(`packages/postgres/src/retention.ts:11`). Conserva confirmaciones, unicidad y
rastro según la [política de conservación](conservacion-y-expediente.md).

En una copia de pruebas, consulta `information_schema.columns`. Coteja las
tablas y columnas desplegadas con el inventario y comprueba que el rol de
aplicación carezca de permiso de modificación del rastro.

## Clasificación por finalidad

| Alcance | Campos y vínculo | Protección mínima |
| --- | --- | --- |
| Datos financieros transitorios | CLABE, cuenta, referencias y montos cuando la pasarela los entrega en el aviso o consulta. Se vinculan por pedido, intento o transacción. | Restringidos. TLS, memoria de servidor y proyección de campos; identifica dato financiero en el aviso. Evita volcados, logs, analítica y copias del cuerpo crudo. `packages/pagaqr/src/adapters/pey/index.ts:53`, `packages/pagaqr/src/adapters/fetch/index.ts:24`. |
| Constancia SDK | `pagaqr_notice_receipts` guarda `event_id`, `received_at`, `body_sha256`, `transaction_id` y `charge_id`. La tienda puede asociarlos al pago. | Confidenciales. Lectura autorizada, integridad de inserción y exportación con huella. `packages/postgres/migrations/009_notice_receipts.sql:2`. |
| Pedidos de la demo | `store_orders` guarda pedido, versión, líneas, total, cancelación, alta, huella de sesión y fecha de entrega. | Confidenciales. Lectura y escritura del ciclo con rol limitado. `apps/demo/src/store/store-schema.ts:5`. |
| Presentación de aviso en la demo | `store_privacy_notices` vincula pedido, versión y hora. La sesión del comprador se controla fuera del rastro del pago. | Confidenciales. Consulta autorizada y escritura idempotente por pedido y versión. `apps/demo/src/store/store-schema.ts:18`. |
| Rastro, comprobantes y evidencia | Pedido, pagos, confirmaciones, incidencias, entrega y expedientes ligados al titular. | Confidenciales. Protege acceso, integridad, cifrado y bitácora; aplica plazo mercantil, fiscal o de tratamiento según cuál sea el original o soporte. |
| Diagnóstico agregado | Estado o frecuencia sin identidad ni referencias individuales. | Interno. Controla destinatarios, autenticidad del origen y acceso; conserva solo por finalidad de diagnóstico. |

Para información restringida separa credenciales por entorno y limita la
captura técnica a la ventana indispensable. En la sonda se usa custodia
aislada, cifrado, acceso y baja según el [runbook de campaña](../runbooks/campana-captura-pey.md).
Para información confidencial programa la purga de material efímero y
documenta el plazo de originales, bloqueos y copias. Para diagnóstico usa la
[política de registros](../security/inventario-de-registros.md#acceso-retención-y-alertas).
Cada grupo se cifra según su medio, verifica integridad antes de restaurar
y requiere autorización nominativa para consulta o exportación.

## Plazos por finalidad

| Finalidad | Plazo y acción |
| --- | --- |
| Operación temporal | Purga la huella del intento al agotar la ventana efectiva de push, las huellas de sesión a una hora de su observación y el QR al vencer. Ejecuta `purgeExpiredPhoneData` por lotes con el dueño. La purga conserva las filas de pago, confirmaciones y rastro. [Purga del SDK](../../packages/postgres/src/retention.ts). |
| Cancelación de datos personales | Bloquea el acceso ordinario y conserva los datos para determinar responsabilidades durante el plazo de prescripción aplicable. Suprime al vencer ese plazo. Si una obligación legal o un supuesto del art. 25 exige conservar el original, mantenlo íntegro y limita su uso a esa finalidad. [LFPDPPP, arts. 24 y 25](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf#page=5). |
| Custodia de evidencia del pago | Conserva huella, vínculo, acuse y rastro bajo acceso restringido e integridad verificable. La tienda documenta el plazo según la finalidad y el soporte aplicable. Si custodia un original, preserva su integridad y acceso autorizado, también al cancelar. [Expediente](conservacion-y-expediente.md#recepción-y-evidencia). |
| Originales y documentación fiscal | Regla general de **cinco años** desde la presentación o el vencimiento de la declaración relacionada. Si el acto tiene efectos fiscales prolongados, cuenta desde la presentación de la declaración del último ejercicio con esos efectos. Si hubo recurso o juicio, cuenta desde la firmeza de la resolución. Conserva las declaraciones y documentos societarios enumerados en el art. 30 mientras subsista la sociedad o el contrato aplicable. [CFF, art. 30, párr. 2, reforma DOF 09-04-2026](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf#page=61). |
| Originales mercantiles | Conserva al menos **diez años** los originales de contratos, convenios y compromisos que generan derechos u obligaciones. Para mensajes de datos, conserva la integridad y la posibilidad de consulta. [Código de Comercio, art. 49](https://portalhcd.diputados.gob.mx/LeyesBiblio/PortalWeb/Leyes/Vigentes/PDF/3_241220.pdf#page=15). |
