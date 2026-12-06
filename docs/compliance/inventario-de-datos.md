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

## Datos propios de la tienda de referencia

La ubicación de estas columnas es PostgreSQL de la tienda. Cada responsable
comprueba el acceso de su rol, el cifrado de la base y de sus respaldos,
y la disposición de las copias según la finalidad del registro.

| Tabla | Campos | Sensibilidad y finalidad | Acceso y custodia | Disposición |
| --- | --- | --- | --- | --- |
| `store_orders` | `order_id`, `version`, `lines`, `total_centavos`, `cancelled`, `created_at`, `buyer_session_hash`, `fulfilled_at`, `acceptance`, `phone_use_ended_at` | Confidencial. Identifica el pedido y su sesión, conserva su oferta original y permite detener el uso del celular. `acceptance` registra versión de términos, versión de pedido, total y fecha de aceptación. | La tienda usa el rol de aplicación limitado. El responsable controla los cambios a la asociación y el cese del uso del celular. | Mantén la constancia y la entrega con el expediente del pedido. Bloquea y suprime el vínculo con la sesión según su [finalidad y plazo](#plazos-por-finalidad). |
| `store_privacy_notices` | `order_id`, `notice_version`, `available_at` | Confidencial. Acredita qué versión se puso a disposición y cuándo, por pedido. | El rol de aplicación consulta e inserta. Custodia junto con el aviso publicado. | Conserva mientras se necesite acreditar la puesta a disposición y durante el periodo de responsabilidades aplicable. |
| `store_privacy_consents` | `order_id`, `order_version`, `notice_version`, `purpose`, `consented_at` | Confidencial. Registra la manifestación para una finalidad y las versiones correspondientes. Excluye el número de celular. | El rol de aplicación consulta e inserta. El responsable custodia el aviso y el comprobante de manifestación. | Conserva como evidencia por la finalidad y su plazo aplicable. Ante revocación, cesa el uso futuro y custodia la constancia anterior. |
| `store_privacy_blocks` | `order_id`, `buyer_session_hash`, `case_id`, `blocked_at`, `blocked_until`, `retention_basis`, `release_case_id`, `released_at`, `released_by`, `operator_role`, `purged_at` | Confidencial. Aísla la huella bloqueada y registra expediente, motivo, revisión, liberación y purga. | La asociación bloqueada queda bajo custodia administrativa con acceso restringido. El rol de la aplicación carece de permiso sobre esta tabla. | Suprime la huella al vencer el bloqueo. Si existe retención contractual o legal, exige liberación efectiva antes de purgar. Conserva la constancia mínima según el plazo del caso. |
| `store_evidence_read_audit` | `operator_role`, `occurred_at`, `operation` | Confidencial. Registra la lectura administrativa del expediente y omite sus valores e identificadores. | Solo operación autorizada registra y consulta, en custodia restringida. | Aplica el plazo de bitácora del responsable. Conserva extractos pertinentes con la investigación mientras dure su finalidad. |
| `store_privacy_use_stops` | `order_id`, `case_id`, `stopped_at`, `reason`, `operator_role` | Confidencial. Acredita la revocación u oposición que detuvo el uso del celular. | El responsable de datos personales registra y custodia el expediente. La tienda aplica el cese a partir del pedido. | Conserva mientras deba demostrarse el cese y durante el plazo de responsabilidades que determine el responsable. |
| `store_privacy_corrections` | `case_id`, `order_id`, `corrected_at`, `operator_role` | Confidencial. Acredita una rectificación de la asociación operativa sin copiar sus huellas. | El responsable de datos personales controla la rectificación y custodia su expediente. | Conserva la constancia por el plazo del trámite y de responsabilidades aplicable. La evidencia de pago mantiene su propia finalidad. |
| `store_privacy_requests` | `case_id`, `order_id`, `right_kind`, `received_at`, `respond_by`, `decision`, `reason`, `decided_at`, `communicated_at`, `communication_ref`, `operator_role` | Confidencial. Acredita derecho, plazos, decisión y comunicación mediante referencias al expediente. | El responsable de datos personales tramita el caso y custodia las constancias de identidad y comunicación en un expediente externo restringido. | Conserva durante el trámite y el plazo de responsabilidades aplicable. Suprime copias de contacto vencidas conforme a su finalidad. |
| `store_security_reviews` | `case_id`, `signal`, `status`, `reason`, `assigned_queue`, `reviewed_at`, `impact_scope`, `buyer_advice`, `operator_role` | Confidencial. Registra clasificación, alcance, asignación y recomendación de seguridad. | Operación y seguridad custodian el caso y separan las salidas de diagnóstico. | Conserva durante la investigación, seguimiento y el plazo documentado de responsabilidades o evidencia. |
| `store_security_followups` | `case_id`, `corrective_action`, `verification`, `verified_at`, `operator_role` | Confidencial. Vincula medida correctiva, contraste y responsable al caso. | Solo operación y seguridad autorizadas registran y consultan la constancia. | Aplica el plazo de revisión del incidente y el de conservación de su expediente. |
| `store_order_support` | `order_id`, `requested_at` | Confidencial. Registra el pedido que requiere aclaración y la fecha del primer envío. Guarda las referencias sin texto libre. | El rol de aplicación inserta y consulta. Operación custodia la aclaración y los documentos que el comprador entregue por separado. | Conserva durante la aclaración y por el plazo de responsabilidades que corresponda al pedido y su expediente. |
| `store_refund_reviews` | `case_id`, `order_id`, `amount`, `requested_by`, `requested_at`, `approved_by`, `approved_at`, `resolved_by`, `resolved_at`, `outcome`, `receipt_ref` | Confidencial. Registra solicitud, aprobación y resultado de una revisión de devolución con identidad de operador y referencia opaca al comprobante. | Operación consulta el expediente. Solo las identidades autorizadas ejecutan sus procedimientos. El rol de aplicación queda excluido. | Conserva con el expediente del pago conforme a su finalidad y plazo aplicable. |
| `store_payment_ledger_refs` | `order_id`, `account_ref`, `sale_receipt_ref`, `recorded_by`, `recorded_at` | Confidencial. Fija referencias opacas de cuenta y comprobante con el pedido confirmado y la identidad contable. | Operación registra una vez y consulta. El rol de aplicación queda excluido. | Conserva con el expediente del pago conforme a su finalidad y plazo aplicable. |
| `store_consumer_claims` | `case_id`, `order_id`, `kind`, `requested`, `offer`, `offer_lines`, `paid_centavos`, `sale_receipt_ref`, `evidence_ref`, `basis_ref`, `requested_by`, `requested_at`, `decision`, `decided_by`, `decided_at`, `bonus_centavos`, `resolved_at`, `resolution_ref` | Confidencial. Acredita el expediente de reclamación y la resolución. | Identidades separadas de recepción y revisión. El rol de aplicación queda excluido. | Conserva con el caso y sus plazos de responsabilidades. |
| `store_contract_defaults` | `case_id`, `order_id`, `occurred_on`, `purge_on` | Confidencial. Registra un incumplimiento y el vencimiento calculado por fecha calendario. | Rol administrativo de privacidad. | Suprime tras 72 meses desde el hecho. El pedido y su evidencia tienen plazos propios. |
| `store_privacy_cancellation_terms` | `case_id`, `basis_ref`, `period_from`, `period_value`, `period_unit`, `blocked_until` | Confidencial. Vincula el fundamento al bloqueo. | Rol administrativo de privacidad. | Conserva con el expediente del trámite, conforme al plazo de responsabilidades. |
| `store_privacy_cancellation_reviews` | `case_id`, `checked_at`, `datasets` | Confidencial. Registra el cotejo de vínculos sin copiar valores. | Rol administrativo de privacidad. | Conserva con el expediente del trámite. |
