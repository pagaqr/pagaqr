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
| `pagaqr_events` | `event_id`, `received_at` | Confidencial. Llave de deduplicación (`packages/postgres/migrations/001_initial.sql:22`). |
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
