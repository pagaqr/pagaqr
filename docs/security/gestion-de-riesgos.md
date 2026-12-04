# Gestión de riesgos y proveedores

## Evaluación y aceptación

El proyecto protege la confirmación única con evidencia auténtica, la
confidencialidad del comprador y la continuidad del cobro. Jorge responde por
el riesgo y asigna responsables y recursos. Coordinación mantiene el registro
con los mantenedores, la tienda y los contactos de los proveedores.

| Nivel | Impacto | Probabilidad |
| --- | --- | --- |
| Alto | Pérdida de dinero, confirmación indebida, exposición de datos o secretos, o interrupción grave | Entrada pública o condición habitual con exposición directa |
| Medio | Operación recuperable con afectación limitada | Requiere condiciones adicionales o una cuenta autorizada |
| Bajo | Sin cambio de decisiones, datos o seguridad material | Requiere condiciones excepcionales o varios controles fallidos |

Ordena primero por impacto y luego por probabilidad. Registra riesgo
inherente y residual, evidencia, control, responsable, fecha y decisión de
mitigar, evitar, transferir o aceptar. El proyecto tiene tolerancia cero a
publicar cambios con una vía conocida de confirmación indebida, doble entrega
o exposición de secretos. Los demás riesgos residuales altos bloquean el
cambio hasta mitigación o excepción aprobada por Jorge. Cada excepción tiene
límite de alcance, control compensatorio, vencimiento y criterio de cierre.

## Seguimiento

Coordinación revisa cada semana operativa, antes de publicar y después de
incidente, cambio de proveedor, amenaza o requisito. Registra alertas altas
abiertas y vencidas, fallos de verificación por SHA, incidentes de pago,
rotaciones y recuperaciones ensayadas. Presenta desviaciones a Jorge para
ajustar recursos, controles o política y comunica cambios al equipo y a
proveedores afectados.

Usa un registro privado para alertas de GitHub, avisos de npm y mantenedores,
CISA KEV y reportes recibidos. Registra versión y alcance afectados, evidencia,
encargado, mitigación, plazo y verificación de cierre. Retira componentes sin
soporte o sustituye su versión según el riesgo. Aplica los
[plazos de seguridad](../../SECURITY.md#severidad-y-plazos).

## Cadena de suministro

| Servicio | Prioridad | Evidencia que revisa el responsable |
| --- | --- | --- |
| pey y participante bancario | Crítica | Integridad y disponibilidad del pago, firma, revocación, conciliación, atención y salida. |
| Neon | Crítica para PostgreSQL alojado | Roles, cifrado, respaldo, restauración y eliminación al cierre. |
| Vercel | Alta | Accesos y secretos por entorno, gate, despliegues y recuperación. |
| GitHub | Alta | Identidad, protección de cambios, CI por SHA y auditoría. |
| npm | Alta | Publicador, 2FA, integridad, procedencia y avisos. |

Antes del alta evalúa alcance, datos, incidentes, soporte, dependencias,
licencias y reemplazo. Incorpora requisitos al contrato y revisa cambios,
evidencia y planes de salida al renovar. La tienda conserva su
[matriz contractual](../compliance/responsabilidad-compartida.md#contratación-y-revisión)
y los proveedores se incorporan al [plan de respuesta](../runbooks/respuesta-a-incidentes.md).

`gh run list --workflow ci.yml --branch main --limit 5` debe mostrar
corridas identificables para cotejar contra el SHA y resultado publicados.
