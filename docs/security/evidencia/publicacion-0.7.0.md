# Evidencia de la publicación en npm 0.7.0

## Versiones y tarballs

Cotejo del 6 de diciembre de 2026. El registro público devolvió los cinco
paquetes como `latest` en `0.7.0`, con licencia Apache-2.0. Los tarballs
descargados de npm coinciden byte por byte con sus artefactos de staging.
El SHA-256 se cotejó con `release.json`; el SHA-512, con `dist.integrity`
y con el sujeto de la atestación de procedencia de cada paquete.

| Paquete en npm | Corrida de staging | SHA-256 del tarball |
| --- | --- | --- |
| [pagaqr](https://www.npmjs.com/package/pagaqr/v/0.7.0) | [47621216262](https://github.com/pagaqr/pagaqr/actions/runs/47621216262) | `bd91d51c03b88fbf63305636378586f004387cfd5fe0be13514a2c5cc197f1e5` |
| [@pagaqr/postgres](https://www.npmjs.com/package/@pagaqr/postgres/v/0.7.0) | [47622451437](https://github.com/pagaqr/pagaqr/actions/runs/47622451437) | `4c0db841b1f35b4a813083304f29c580135f14ed11a18f8a98bf554b0e411782` |
| [@pagaqr/checkout-react](https://www.npmjs.com/package/@pagaqr/checkout-react/v/0.7.0) | [47622461438](https://github.com/pagaqr/pagaqr/actions/runs/47622461438) | `a577494d078f8dad8d9395ebf4ad3f81dba87ab7bc92be54ee4ef2fa013c6a17` |
| [@pagaqr/check](https://www.npmjs.com/package/@pagaqr/check/v/0.7.0) | [47622471083](https://github.com/pagaqr/pagaqr/actions/runs/47622471083) | `6c83cfc37582abdb749c9bfa2dbe01d862d784efac8b0d010dce0885b8d00610` |
| [@pagaqr/mcp](https://www.npmjs.com/package/@pagaqr/mcp/v/0.7.0) | [47622481137](https://github.com/pagaqr/pagaqr/actions/runs/47622481137) | `cf8c57a2bcd8ad03c53edd5538ec23343e6e3610c2001745faf59ec9e3ac0277` |

## Procedencia y aprobación

Las cinco atestaciones de procedencia vinculan el artefacto con
`pagaqr/pagaqr`, `refs/heads/main`, `.github/workflows/release.yml` y el
SHA `8ecd00876ec25e720b2b444a28f0030f577d97d8`. Identifican el
runner hospedado por GitHub y la corrida de la tabla. El job de
preparación usó el lockfile congelado. El job con OIDC cotejó la huella
antes de enviar el tarball a npm con procedencia. Los cinco expedientes
de staging apuntan a los mismos gates del SHA.
[CI](https://github.com/pagaqr/pagaqr/actions/runs/47614984229).
[CodeQL](https://github.com/pagaqr/pagaqr/actions/runs/47614984221).

El historial de cada corrida registra que Erasmo aprobó `npm-staging`
y que Jorge disparó el flujo. El responsable informó la aprobación en
npm mediante `npm stage approve` y segundo factor. La consulta pública
de npm confirma la distribución y su atestación de publicación.

## Verificación por la tienda

Al instalar las cinco versiones exactas en un proyecto desechable con
scripts desactivados, `npm audit signatures` verificó 103 firmas del
registro y 33 atestaciones en todo el grafo instalado. El conteo incluye
dependencias transitivas. Consulta `dist.attestations` de la versión
exacta y coteja el repositorio, el SHA y su corrida.
[Procedimiento de verificación](../../runbooks/publicar-paquetes.md#verificar-y-completar-una-versión).
[Verificación de procedencia de npm](https://docs.npmjs.com/viewing-package-provenance/).

Antes de incorporar PagaQR, registra en la evaluación del proveedor los
paquetes y versiones que usará la tienda, su función, el resultado del
cotejo de procedencia, los avisos abiertos que la afecten y quién revisa
el riesgo. Usa el reporte de Check del SHA y registra cada cambio de
versión en la siguiente revisión.
[Gestión de riesgos y proveedores](../gestion-de-riesgos.md#cadena-de-suministro).

## Licencias, SBOM y límites del corte

Cada tarball de la tabla contiene `LICENSE`, `NOTICE`, `CHANGELOG.md`
y su inventario CycloneDX 1.6 en `dist/sbom.cdx.json`. Se cotejaron las
identidades y orígenes de distribución de las dependencias de producción.
La entrada interna de `pagaqr` en el inventario de Check apunta al mismo
repositorio y versión atestada. Los manifiestos declaran los peers que
resuelve la tienda. El SBOM aún omite el proveedor y la licencia para
parte de los componentes y el autor del inventario.
[Campos requeridos por OSPS](https://baseline.openssf.org/versions/2026-08-28.html#software-bill-of-materials).

`pagaqr@0.0.1` seguía disponible con `UNLICENSED` y sin aviso de
obsolescencia al momento del cotejo. MySQL, MongoDB, DynamoDB y Express
no devolvieron versiones en el registro público. GitHub aún no mostraba
etiquetas ni Releases para el corte. Los artefactos de Actions conservan
los expedientes de staging sujetos a su caducidad. Las notas incluidas
en los tarballs describen la preparación del corte y su empaquetado
de forma general.

La corrida dirigida de Scorecard v5.7.0 sobre el mismo SHA dio 10/10
en `Packaging`. Detectó el job `stage` en `.github/workflows/release.yml:69`.
`Signed-Releases` devolvió -1, con el motivo `no releases found`.
[Alcance de las comprobaciones de Scorecard](https://github.com/ossf/scorecard/blob/d7552fb3cdc05e9f6426177d3328887304fce554/docs/checks.md#packaging).
