# Revisión de controles del corte

Este registro describe la revisión documental del 4 de diciembre de 2026 de
la integración hasta `000d035`. Se contrastaron fuentes, resultados ya
registrados y límites de cobertura. Las decisiones y aprobaciones de
operación corresponden a sus titulares.

## Objetivos y resultados

| Objetivo | Indicador comprobado | Límite y seguimiento |
| --- | --- | --- |
| Confirmación única y entrega íntegra | El ensayo aislado registró 12 órdenes y 24 avisos y una confirmación por orden. Los casos de contrato acreditan duplicados. | Conserva el control del CI y mide producción con el operador. `test/repo/docker-load.test.ts:25`. |
| Publicar solo el artefacto del SHA comprobado | El gate de publicación exige CI y CodeQL de ese SHA. La regla de etiquetas observada en GitHub bloquea actualización y borrado sin bypass. | El 4 de diciembre GitHub devolvió activa la regla `28722305`. Falta la publicación aprobada con su atestación. `.github/workflows/release.yml:39`. |
| Prevenir la exposición en los canales del SDK | El logger proyecta campos y la prueba introduce valores centinela. El inventario ubica además los destinos fuera del SDK. | Los responsables corroboran acceso, retención y señales de esos colectores. `packages/pagaqr/test/unit/logger.test.ts:75`. |
| Conservar pagos al restaurar | El contrato de PostgreSQL protege unicidad y roles. El procedimiento define pausa, cotejo y reapertura. | Falta el ensayo de restauración integral con evidencia de entrega y autorización de reapertura. `packages/postgres/test/integration/migrations.test.ts`. |

## Revisión de un hallazgo verificado

El catálogo arrastraba una versión vulnerable de KaTeX por medio del
renderizador de ecuaciones usado por las herramientas de Markdown. El
análisis de dependencias relacionó la alerta GHSA-238p-pmpm-9mq7 con ese
paquete. Una actualización automática quedó sin solución dentro del rango
del consumidor. El problema operativo era que el rango transitivo fijaba
una versión vulnerable aun con el catálogo directo al día.

El equipo aplicó un reemplazo acotado en el lockfile, comprobó la versión
resuelta con la prueba del workspace y ejecutó el análisis de producción.
La corrección local tiene evidencia. El cierre externo de la alerta se
comprueba con la siguiente observación de Dependabot en la rama principal.
Operación de dependencias coteja ese resultado antes de reportar el cierre.
`test/repo/workspace-security.test.ts:113`, `pnpm-workspace.yaml`.

## Comparación de causas y decisiones

| Observación | Análisis | Acción comprobable |
| --- | --- | --- |
| KaTeX transitivo y política de dependencias | Los controles de las dependencias directas no bastaban para acreditar la versión resuelta. | Conserva el caso del lockfile y el análisis de producción del gate. |
| El SDK recibía un cuerpo de aviso antes de aplicar el máximo | La cota estaba después de materializar los bytes. | El receptor lee con un máximo y la prueba contrasta el límite y el exceso. `packages/pagaqr/test/integration/notice-http.test.ts:20`. |
| La demo migraba con el rol de operación | La composición y la preparación del esquema compartían identidad. | Se separó la preparación y el arranque bloquea al dueño como rol de operación. `apps/demo/test/postgres/database-role.test.ts:10`. |

El patrón revisado es la diferencia entre una regla documentada y su ejecución
en el punto de entrada normal. Coordinación vincula cada caso con su prueba
negativa y sigue alertas abiertas, resultado del gate por SHA y controles sin
ejercicio. Una nueva frontera de confianza, requisito o proveedor reabre la
evaluación del [modelo de amenazas](modelo-de-amenazas.md).

## VEX del SDK ante el aviso de KaTeX

El [OpenVEX](evidencia/pagaqr-ghsa-238p-pmpm-9mq7.openvex.json) registra
`not_affected` para el SDK de PagaQR del corte `50a5ca2`. El
[SBOM CycloneDX 1.6](evidencia/pagaqr-50a5ca2.cdx.json) conserva el grafo de
producción de ese artefacto con 34 componentes. KaTeX no está incluido.
El aviso correspondía al linter de documentación.
[Aviso de KaTeX](https://github.com/KaTeX/KaTeX/security/advisories/GHSA-238p-pmpm-9mq7).

SHA-256 del SBOM publicado:
`104e5c51a5e879556fe03ee8722471030e360cf88735b0e98828e61914c7aa45`.
Para cotejar el grafo desde ese commit, ejecuta `pnpm --filter pagaqr sbom
--prod --lockfile-only --sbom-format cyclonedx --sbom-spec-version 1.6`.
Comprueba la identidad del SDK y el inventario de componentes.
