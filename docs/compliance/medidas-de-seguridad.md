# Medidas de seguridad de datos personales

Completa y aprueba este registro para el entorno y encargados de la tienda.
Identifica función de seguridad, suplente, responsables de base, aplicación,
soporte, privacidad y revisores de proveedores. Define quién autoriza, aplica
y comprueba cambios. Mantén el deber de confidencialidad tras la baja y
revoca accesos, sesiones y permisos de terceros.
[LFPDPPP, arts. 18, párrs. 1–2, 20 y 58, frs. IV, VIII–IX y XI.
Reglamento, arts. 57, 59 y 61, fr. II](responsabilidad-compartida.md#textos-de-referencia).

| Campo a completar | Qué registra la tienda |
| --- | --- |
| Dato y tratamiento | [Conjunto y ubicación, titular, finalidad y base, volumen, sensibilidad, vigencia y proveedores]. Parte del [inventario](inventario-de-datos.md). |
| Riesgo | [Amenaza, probabilidad, consecuencia al titular, antecedentes, desarrollo tecnológico, impacto y prioridad]. Compara con tus medidas para información propia. |
| Controles | [Medida requerida, medida actual, evidencia y dueño]. Incluye medidas administrativas de autorización, técnicas de identidad, cifrado y copias, y físicas para equipos, locales y centros de datos. |
| Acceso privilegiado | [Persona o servicio, autorización, rol, alcance, expiración y registro de consulta, copia, cambio o borrado]. Exige evidencia equivalente a operadores de terceros. Conserva registros ante acceso indebido. |
| Brechas y plan | [Faltante, control temporal, acción, operador, fecha y comprobación de cierre]. |
| Auditoría calendarizada | [Fecha, revisor, sistemas, muestra, resultado y seguimiento]. Coteja el rol efectivo de operación con los permisos separados de migración (`packages/postgres/src/roles.ts:14`). |
| Capacitación | [Rol, persona, fecha, ejercicio y resultado]. Integración valida accesos y salidas, operación ensaya restauración y revocación, y soporte tramita ARCO y notificación. |
| Reevaluación | [Disparador, fecha, medidas revisadas y aprobación]. Aplica por mejora continua, cambio sustancial en datos, uso o proveedor, vulneración u otra afectación. |

Documenta principios y fines en el [aviso](privacidad-del-checkout.md).
Autoriza los cambios de finalidad antes de tratar datos y conserva evidencia
de la autorización. Repite la revisión cuando cambien los encargados o una
medida quede obsoleta. [Reglamento, arts. 60, párr. 1, frs. III–IV y párr. 2,
frs. I–II, 61, frs. III–VIII, y 62, frs. I–IV. CPF,
art. 211 Bis 1, párrs. 1–2](responsabilidad-compartida.md#textos-de-referencia).

## Práctica de manejo de datos

Capacita por rol y registra el resultado en el campo de capacitación.
Usa un pedido y una llave ficticios. Integración captura la llave por la
terminal local, verifica que el archivo quede excluido de Git y coteja
que la llave no salga al chat ni al diagnóstico. Soporte confirma que
una sesión ajena no puede leer el pedido y prepara un expediente con los
datos mínimos y sin información de otras personas. Operación ensaya
revocación, control de acceso y restauración de una copia aislada.
Conserva el resultado y los permisos o controles corregidos.

## Inspección de locales y equipos

En el inventario, marca dónde se almacenan, consultan o exportan datos de
la tienda. Por sitio identifica dueño, equipos, soportes y personas con
acceso físico. Usa el volumen y la sensibilidad de los datos para decidir
qué inspeccionar. Registra sitio, riesgo, medida, resultado, evidencia,
responsable y fecha de corrección.

En estaciones propias, coteja el cifrado del disco, el bloqueo de pantalla
y el retiro de soportes. Comprueba con un archivo sintético que una sesión
bloqueada impide la consulta y que las copias autorizadas quedan en un medio
inventariado. En un local compartido, coteja acceso a los equipos y a las
copias con el responsable del sitio. En el centro de datos contratado,
registra sede o región, alcance y vigencia de la evidencia del proveedor.
Si un sitio queda sin evidencia o falla el cotejo, evita guardar datos ahí
hasta corregirlo o aprobar y comprobar una medida compensatoria. Repite el
cotejo al cambiar de sitio, equipo, encargado o tipo de datos.
[LFPDPPP, arts. 18 y 58, fr. XI, y Reglamento, arts. 57, 60 y 61](responsabilidad-compartida.md#textos-de-referencia).
