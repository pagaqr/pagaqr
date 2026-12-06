# Monitoreo y alertas de la demo

El [workflow](../../.github/workflows/production-monitor.yml) coteja cada
seis horas los encabezados del dominio de producción de la demo. El
integrador de una tienda mixta puede habilitar la comprobación periódica
de sus páginas de pago con un
[inventario aprobado](../compliance/alcance-pld-y-pci.md#verificación-en-el-monitor-periódico).
El job de reporte abre un issue con la etiqueta `monitor-produccion` y un
enlace a la corrida. Si el incidente sigue abierto, reutiliza ese canal.

## Ejercicio controlado

El 5 de diciembre de 2026 a las 22:24, hora de Ciudad de México, el ejercicio
detectó un cambio de encabezados en una página sintética. El reporte abrió
el issue con la etiqueta `monitor-prueba`. La corrida muestra los dos jobs
de producción omitidos. El ejercicio usó un resultado local y GitHub para
publicar la alerta.
[Corrida del ejercicio](https://github.com/pagaqr/pagaqr/actions/runs/47608008075).
[Alerta recibida](https://github.com/pagaqr/pagaqr/issues/23).

Usa el disparo manual del
[workflow de ejercicio](../../.github/workflows/production-monitor-exercise.yml)
para repetirlo. Comprueba
que el issue lleve la etiqueta de prueba y apunte a la corrida. En un
incidente de producción, revisa el alcance, asigna la atención y conserva
la evidencia del cierre con el caso.

El alcance de estas alertas es el dominio, los encabezados y la página
aprobada cuando se habilita. Los eventos del runtime, los almacenes, las
dependencias y los compromisos de cada proveedor requieren sus propios
orígenes y constancias de seguimiento.
