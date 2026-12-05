# Revisión de proveedores de la demo

Revisión del 4 de diciembre de 2026. Las referencias son las versiones
públicas consultadas. El titular de cada cuenta conserva por separado
el plan, la versión aceptada y el acuerdo particular que corresponda.
Para la operación se mantienen la
[matriz de responsabilidades](responsabilidad-compartida.md) y el
[procedimiento de despliegue](../runbooks/desplegar-la-demo.md).

## Vercel

Opera el runtime y el borde. El titular del proyecto administra el
acceso y el destino de registros, y coteja el SHA antes de promover.
Los términos del 19 de octubre de 2026 remiten al acuerdo de datos
según el uso. El DPA público vigente desde el 31 de marzo de 2026
distingue el tratamiento como encargado y los planes a los que aplica.
Verifica el plan contratado antes de asignarle obligaciones del DPA.
El canal público de reporte de seguridad consta en las condiciones.
[Términos](https://vercel.com/legal/terms) · [DPA](https://vercel.com/legal/dpa).

La nota pública de incidente de abril de 2026 vuelve prioritario revisar
permisos de integraciones y destino de diagnósticos. Decisión de esta
revisión: acotar los accesos de la demo y usar la comprobación del
despliegue para verificar el mismo SHA y el entorno de producción.
El responsable del despliegue registra la primera observación del monitor
después de promover y revisa después de cambios de integración o de plan.
Esta revisión de la señal pública carece de evidencia de impacto en
PagaQR. [Nota de incidente de Vercel](https://vercel.com/kb/bulletin/vercel-april-2026-security-incident)
· [Colectores y alertas](operacion-segura.md#centralización-de-alertas).

## Neon

Opera PostgreSQL alojado. La tienda limita el rol de aplicación, prepara
el esquema con una identidad separada y comprueba restauración y TLS.
El anexo público del 14 de octubre de 2026 remite al acuerdo de Databricks
y describe seguridad compartida. La arquitectura de Neon aporta
restauración a un instante según el historial del plan. Para confirmar
cómo se recupera la demo, el operador coteja su ventana, el alcance
y una restauración en rama aislada. Ante un fallo de permisos o de copia,
abre un caso en el canal de soporte del proyecto. El requisito de
seguimiento queda vinculado al procedimiento de recuperación.
[Anexo de Neon](https://neon.com/platform-terms)
· [Restauración](https://neon.com/storage)
· [Recuperación de pagos](../runbooks/recuperar-pagos.md).

## pey

Koshi opera el API de mensajes CoDi. La liquidación corresponde a las
instituciones bancarias. En la versión pública del 13 de octubre de
2026, la cláusula 9 asigna el papel de encargado a Koshi respecto de
los datos de pagadores remitidos por el integrador para ese API. El
operador de cobros registra el destinatario, mantiene la verificación
de firma y concilia contra consultas autorizadas. Para cambios o
incidentes usa el Panel o el canal de soporte del integrador y conserva
la versión y la notificación que apliquen. Las cláusulas 4.4 y 5.5 fijan
condiciones de cambio y aviso. Antes de aceptar una modificación de
alcance, coteja su impacto en la firma, la confirmación y los datos
enviados. El simulador permite repetir el contrato observado en local
sin emitir pagos ni alertas hacia pey.
[Términos del API, cláusulas 4.4, 5.5 y 9](https://pey.mx/legal/terminos-api)
· [Contacto público](https://pey.mx/contacto)
· [Contrato de integración](../runbooks/contrato-pey-real.md).

## Evaluación de cambios de proveedor

Antes de contratar, renovar con un cambio de alcance o conceder acceso
a datos o a cobros, el responsable abre un registro de evaluación con
proveedor, alternativa, servicio, datos y motivo de criticidad. Adjunta
la versión del acuerdo, los encargados, el control de acceso, el medio
de aviso de incidentes y las condiciones de devolución o eliminación.
Si un control crítico depende del servicio, pide evidencia del plan y
acuerda cómo comprobarlo en un entorno aislado. Registra faltantes,
condiciones de aprobación, persona que decide y fecha de decisión.
Conserva el registro anterior a la aprobación y repite la evaluación si
cambian el plan, los datos o las operaciones que el servicio puede ejecutar.
