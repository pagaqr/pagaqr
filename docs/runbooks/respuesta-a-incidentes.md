# Respuesta a incidentes

Coordinación recibe y dirige. El mantenedor disponible suple el triage.
Erasmo opera despliegue y contacto técnico con la tienda y el proveedor.
Jorge decide divulgación pública, excepciones y reapertura del proyecto.
Cada tienda identifica su responsable y suplente de pago, infraestructura y
privacidad. Mantén en un directorio privado el contacto de guardia de cada
tienda, pey por su canal contractual y los servicios afectados.

| Señal | Acción |
| --- | --- |
| Una firma inválida, reintento aislado o retraso sin impacto | Evento. Registra, correlaciona con tráfico normal y vigila. |
| Rechazos sostenidos fuera de la línea base o interrupción de conciliación | Investiga de inmediato. Declara incidente si afecta la recepción legítima o coincide con anomalías de cuenta, acceso o dinero. |
| Confirmación sin pago, doble entrega, llave expuesta o acceso a pedido ajeno | Incidente crítico. Contén al detectarlo y avisa de inmediato a responsables y operadores afectados. |
| Afectación confirmada acotada, con control compensatorio | Incidente. Asigna severidad y plazo según [la política](../../SECURITY.md#severidad-y-plazos). |

1. **Valida y acota.** Recibe por [el canal privado](../../SECURITY.md),
   correlaciona señales, versión y despliegue. Estima afectados, periodo,
   pedidos, servicios y datos. Confirma el alcance con la base, el proveedor
   y los responsables de cada entorno. Actualízalo con evidencia.
2. **Escala y comunica.** Abre un canal privado y registra fecha, severidad,
   alcance, acción, dueño y próxima actualización. Da aviso al equipo y a la
   tienda al confirmar afectación, y a pey, banco o alojamiento si involucra su
   cuenta o servicio. Usa el contacto alterno si falla el canal principal.
   La tienda aplica el [procedimiento de datos](../compliance/privacidad-del-checkout.md#vulneraciones).
3. **Contén y preserva.** Aísla versión, cuenta o ruta afectada. Pausa cobros
   y entrega cuando el pago o pedido no sean confiables. Conserva los avisos
   por el canal acordado con pey. [Revoca llaves comprometidas](politica-de-llaves.md).
   Registra cada actuación, hora UTC, actor, origen, huella, acceso y traslado
   de piezas en una bitácora restringida.
4. **Erradica y recupera.** Corrige la causa, revoca accesos indebidos y
   verifica que la afectación cesó. Coordinación autoriza recuperación con
   causa contenida, evidencia preservada y copia o versión elegible. Revisa
   compatibilidad de esquema y aplica el [runbook de recuperación](recuperar-pagos.md).
   Publica el aviso coordinado cuando corresponda.
5. **Cierra.** Documenta alcance final, secuencia, causa raíz, controles que
   fallaron, cambios, verificación, dueño y fecha de cada acción. Revisa el
   registro trimestralmente para detectar causas recurrentes y modificar
   controles. Agenda un ejercicio de mesa trimestral con tienda y proveedor
   sobre exposición de llave, pago indebido o recuperación. Registra resultado
   y acciones con responsable.

`gh run view <corrida> --json headSha,conclusion` debe identificar el SHA y
la conclusión del despliegue evaluado.

## Registro de caso y lecciones

Conserva por caso el identificador, origen, fecha UTC, clasificación,
alcance, verificación y responsable. El registro de custodia anota origen,
huella SHA-256, versión, custodio, permiso, traslado y comprobación posterior.
Mantén evidencia original y copias de trabajo con acceso restringido.
Cuando uses una referencia bancaria o de un tercero, registra además lo
que necesita confirmación por ese tercero.

La [revisión de controles](../security/revision-de-controles.md#revisión-de-un-hallazgo-verificado)
registra el triage del hallazgo KaTeX y la corrección aplicada al lockfile.
Úsala para contrastar versión afectada, origen, causa, alcance, verificación
y cierre externo pendiente. La comparación entre ese caso y otros cambios
prueba la revisión documental de causas. Los incidentes que afecten la
operación siguen requiriendo registro de actuación y respuesta.
