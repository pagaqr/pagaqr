# Evidencia de la publicación en npm 0.8.0

## Versiones y tarballs

Cotejo del 9 de diciembre de 2026. El registro público devolvió los cinco
paquetes como `latest` en `0.8.0`, con licencia Apache-2.0. Los tarballs
descargados de npm coinciden byte por byte con sus artefactos de staging:
el SHA-256 que registró cada corrida, y el SHA-512 con
`dist.integrity` y con el sujeto de la atestación de procedencia.

| Paquete en npm | Corrida de staging | SHA-256 del tarball |
| --- | --- | --- |
| [pagaqr](https://www.npmjs.com/package/pagaqr/v/0.8.0) | [48420402916](https://github.com/pagaqr/pagaqr/actions/runs/48420402916) | `c8591a459f464c9476c0e0d6e0951228642bf7b1bad6a3530b03f5a6b0971586` |
| [@pagaqr/postgres](https://www.npmjs.com/package/@pagaqr/postgres/v/0.8.0) | [48420418780](https://github.com/pagaqr/pagaqr/actions/runs/48420418780) | `6013abe74f3d25786dea95d3850329dcca84148bbd9918cce2576b320b78c758` |
| [@pagaqr/checkout-react](https://www.npmjs.com/package/@pagaqr/checkout-react/v/0.8.0) | [48420450878](https://github.com/pagaqr/pagaqr/actions/runs/48420450878) | `1ce807a4f9c0e9ade94f6691e479b46285e7f0391e6d8ca6bb7260bf3455c53b` |
| [@pagaqr/check](https://www.npmjs.com/package/@pagaqr/check/v/0.8.0) | [48420435233](https://github.com/pagaqr/pagaqr/actions/runs/48420435233) | `f5f9189a0ea24efa964b286b38d98076bd25a2945bcbc1835850224532a5f7eb` |
| [@pagaqr/mcp](https://www.npmjs.com/package/@pagaqr/mcp/v/0.8.0) | [48420465744](https://github.com/pagaqr/pagaqr/actions/runs/48420465744) | `33cd75be4c79b45fe0f39410180609233d595ef2fcea5e2ea8ebde7aceea717d` |

`@pagaqr/postgres` y `@pagaqr/check` declaran `pagaqr` como peer con
`^0.8.0`. Las 11 huellas de migraciones que trae la plantilla de
`@pagaqr/mcp` coinciden con las 11 migraciones de `@pagaqr/postgres`,
incluida la `011_history_moves_forward.sql`.

## Procedencia y aprobación

Las cinco atestaciones de procedencia vinculan el artefacto con
`pagaqr/pagaqr`, `refs/heads/main`, `.github/workflows/release.yml` y el
SHA `550acc6c1f0594b5227408034ec3f027f5235f03`, y cada una nombra la corrida
de la tabla. Ese SHA tiene el CI y CodeQL en verde.
[CI](https://github.com/pagaqr/pagaqr/actions/runs/48417438809).
[CodeQL](https://github.com/pagaqr/pagaqr/actions/runs/48417438905).

Jorge disparó las cinco corridas y Erasmo aprobó `npm-staging` en cada una;
el historial de las corridas lo registra. Jorge aprobó cada etapa en npm con
`npm stage approve` y segundo factor.

## Verificación por la tienda

Al instalar las cinco versiones exactas con sus peers en un proyecto
desechable, con scripts desactivados, `npm audit signatures` verificó 103
firmas del registro y 33 atestaciones, y `npm install` no reportó
vulnerabilidades.
[Procedimiento de verificación](../../runbooks/publicar-paquetes.md#verificar-y-completar-una-versión).

## Etiquetas y Releases

La finalización de `release.yml` falló en las cinco corridas al buscar la
etiqueta: cuando no existía, `gh api` escribía el cuerpo del 404 en la
salida, y el flujo lo tomaba como una etiqueta con otro SHA. Por ese defecto
la 0.7.0 tampoco tuvo etiquetas ni Releases. La consulta ahora usa
`git/matching-refs` y no oculta los errores; las etiquetas de la 0.8.0 se
crean al volver a correr la finalización sobre el flujo corregido.

## Alcance del corte

MySQL, MongoDB, DynamoDB y Express subieron a 0.8.0 en el repositorio y
siguen sin publicarse en npm.
