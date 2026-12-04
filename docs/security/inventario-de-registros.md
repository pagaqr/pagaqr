# Inventario de registros de operación

## Fuentes y límites

| Capa | Eventos y contenido | Formato, destino y uso |
| --- | --- | --- |
| SDK de cobro y Fetch | Límite de push, varios celulares, acceso denegado y errores controlados. El celular permitido se enmascara. | Evento, componente, hora UTC y campos permitidos en el destino que inyecta la tienda (`packages/pagaqr/src/adapters/logger/index.ts:35`, `packages/pagaqr/src/adapters/logger/index.ts:83`, `packages/pagaqr/src/adapters/logger/index.ts:109`). |
| Avisos y conciliación | Firma inválida, tamaño, aviso pendiente, no identificado o repetido, listado no disponible y discrepancia. Los identificadores permitidos se resumen y se omiten si son solo dígitos. | Mismo logger. Correlaciona rechazos y pagos pendientes sin conservar cuerpo ni cabeceras. |
| Arranque, cron y entrega | Cuenta sin verificar, Bearer incorrecto, fallo del trabajo y reentrega. | Mismo logger en el montaje de referencia. Relaciona consecuencias con cobros, conciliación y efecto de entrega. |
| HTTP y CSP de la tienda | Método, ruta, estado, hora, entorno, origen e IP solo si son necesarios y provienen de un borde confiable. Los reportes de navegador se reducen a directivas conocidas. | Colector HTTP del comercio y salida controlada del receptor de reportes (`apps/demo/src/store/csp-reports.ts`). |
| Base | Intento, constancia de aviso, decisión, incidencias, rastro y entrega. | Filas de PostgreSQL. La consulta administrativa autorizada reúne evidencia del pedido (`packages/postgres/src/order-evidence.ts:52`). |
| Sonda | Rechazo de dominio, recepción y purga del ambiente aislado. Registra categorías y booleanos sin valores de la solicitud. | Salida de la función y base de captura bajo custodios distintos (`tools/pey-capture/src/runtime.ts:23`, `tools/pey-capture/src/runtime.ts:64`). |
| CI, dependencias y publicación | SHA, aceptación del gate, ejecución de controles, SBOM y procedencia del artefacto. | Historial de Actions y artefactos de GitHub; asocia la atestación a la versión de npm (`.github/workflows/release.yml:71`, `.github/workflows/release.yml:152`). |

El catálogo normativo de eventos y campos del SDK es
`packages/pagaqr/src/adapters/logger/index.ts:76`. En la demo, el destino del
SDK se configura en `apps/demo/src/pagaqr/compose.ts:39`. El integrador
registra los destinos adicionales antes de habilitarlos.

## Acceso, retención y alertas

El operador usa roles separados de escritura, consulta y exportación.
Restringe el diagnóstico a soporte y seguridad, y los respaldos a recuperación.
Para el diagnóstico de aplicación usa 30 días como límite inicial del
montaje de referencia, salvo que el responsable documente otro plazo por
finalidad. Archiva un extracto restringido cuando se abre una investigación.
Define por separado el plazo de evidencias mercantiles y la captura sensible.
La tienda configura y comprueba la caducidad de cada destino.
[Inventario de datos](../compliance/inventario-de-datos.md).

Alerta de inmediato si hay una confirmación sin evidencia, doble efecto de
entrega o credencial comprometida. Para firmas inválidas, accesos denegados,
cupos y discrepancias, fija un umbral según la línea base por entorno y revisa
ráfagas, frecuencia y combinación de señales. La incidencia ordinaria de
negocio se coteja antes de abrir un incidente de seguridad.
[Respuesta a incidentes](../runbooks/respuesta-a-incidentes.md).
