# Cómo auditar PagaQR

Fija el SHA completo que vas a revisar y la versión de cada marco. El
resultado publicado corresponde al requisito y al alcance de su fila. El
corte del Check de riesgos incluye la matriz de riesgos y el manifiesto
`pagaqr.check.json` en la raíz.

## Cadena de trazabilidad

1. Localiza el **marco y requisito** en la [matriz pública](matriz/README.md).
   La [traza por archivo](matriz/por-archivo.md) reúne el resultado y los
   riesgos `PQ` asociados. Su [índice JSON](matriz/por-archivo.json) apunta
   por posición desde cero a las referencias de [evidencia.json](matriz/evidencia.json).
   Cada referencia directa también enumera los requisitos que la citan.
   El [catálogo del corte publicado](matriz/catalogo-requisitos.json)
   conserva el resultado y los riesgos por requisito, incluso sin una
   cita por archivo.
2. Busca el **riesgo PQ y su control** en la
   [matriz de riesgos](../security/matriz-de-riesgos.md) del corte que
   incorpora el manifiesto raíz `pagaqr.check.json`. Coteja el control con
   `controls[].id` y `references` del manifiesto. Los riesgos fuera de
   cobertura tienen su motivo en la matriz y en el reporte de Check.
3. Abre el **archivo y la línea** de la referencia. Si hay una prueba,
   coteja su nombre exacto y su aserción con el caso del manifiesto. Para
   `habilita`, revisa también la instrucción a la parte obligada.
4. Coteja el **mutante y resultado**. El manifiesto declara el archivo del
   mutante y su SHA-256. En el reporte de Check del mismo SHA busca el
   contrapeso `passed`, el mutante `detected` y `restored: true`. Revisa las
   huellas para confirmar la restauración. Un error de preparación, una
   prueba ausente o un fallo ajeno no acreditan detección.

Por ejemplo, la fila `LFPC:art.7-bis.p.1` relaciona el importe del pedido
con `PQ-04` y `PQ-07`. Para seguir este último, coteja el caso de comparación
en centavos y su mutante con el reporte del SHA. [Matriz de la LFPC](matriz/lfpc.md).

## Comprobaciones desde un clon

Desde la raíz, asigna a `sha` el SHA de auditoría y sitúate en ese corte.
Usa las versiones de Node y pnpm indicadas en `.node-version` y `package.json`.

```bash
git switch --detach "$sha"
pnpm install --frozen-lockfile
pnpm exec vitest run --project repo test/repo/compliance-evidence.test.ts
```

El guardia coteja el catálogo público con archivos versionados, líneas y
nombres exactos. Para el Check de riesgos, usa un corte con el manifiesto
raíz. Prepara los servicios locales que requieran los proyectos declarados
en ese manifiesto. Usa el [entorno de pruebas](../../test/README.md) y datos
sintéticos en un clon limpio. `mutate` ejecuta el caso de control y después
la mutación en una copia. El filtro muestra la evidencia de `PQ-07`, la
comparación exacta en centavos.

```bash
pnpm exec jiti packages/check/src/cli/bin.ts verify --root . --json
pnpm exec jiti packages/check/src/cli/bin.ts mutate --root . --json > mutaciones.json
jq -e '.controls[] | select(.id == "pq-07" and .baseline == "passed"
  and .status == "detected" and .restored == true)' mutaciones.json
```

Para probar el mecanismo con una sola mutación sintética desde un corte
anterior, ejecuta el caso de aceptación del CLI.

```bash
pnpm exec vitest run --project check-verification packages/check/test/integration/check-acceptance.test.ts
```

## Reporte de CI por SHA

Con `gh` autenticado, identifica una corrida del workflow `ci.yml` por su ID
o por el SHA de encabezado del PR o push. Copia el ID de la corrida elegida
a `run_id`. Si empiezas por el encabezado, asigna ese SHA a `head_sha` para
buscar la corrida:

```bash
gh run list --repo pagaqr/pagaqr --workflow ci.yml --commit "$head_sha"
```

El nombre del artefacto identifica el árbol que **ejecutó** el job. Un PR
puede ejecutar un árbol de merge con un SHA distinto de su encabezado.
Lista los artefactos vigentes de esa corrida y coteja el SHA que publica
Check con las dos salidas:

```bash
set -euo pipefail
gh run view "$run_id" --repo pagaqr/pagaqr --json headSha,conclusion,jobs
artifact=$(gh api --paginate "repos/pagaqr/pagaqr/actions/runs/$run_id/artifacts" \
  --jq '.artifacts[] | select(.expired == false) | .name' |
  node tools/risk-check/artifact-name.mjs) || exit 1
artifact_sha=${artifact#pagaqr-risk-check-}
gh run download "$run_id" --repo pagaqr/pagaqr --name "$artifact" --dir evidencia-ci
jq -e --arg sha "$artifact_sha" '.sourceRevision == $sha and .ok == true' \
  evidencia-ci/pagaqr-risk-check.json
grep -Fx "SHA $artifact_sha" evidencia-ci/pagaqr-risk-check.txt
grep -F "/blob/$artifact_sha/docs/compliance/como-auditar.md" evidencia-ci/pagaqr-risk-check.txt
```

Coteja `manifestSha256` con el SHA-256 de `pagaqr.check.json` en `artifact_sha`.
Si el artefacto venció, reproduce el caso en el SHA auditado. El artefacto
`pagaqr-check-<SHA>` corresponde a la tienda instalada de ejemplo.

## Alcance y método

El porcentaje mide obligaciones directas y la capacidad propia de habilitar
a la tienda. Quedan fuera las filas que no aplican, las indirectas del
proveedor y del banco y las que requieren evidencia de terceros. La
operación propia de GitHub, Neon y Vercel sigue dentro del cálculo.
[Lista por marco y motivo](matriz/alcance.md).

- La revisión independiente fija alcance, prioriza por riesgo, verifica evidencia y documenta hallazgos. [ISO 19011:2026, cláusulas 4.6–4.8, 5.5.2, 6.4.7 y 6.5](https://www.iso.org/standard/19011).
- Examina artefactos, entrevista a responsables cuando se necesita corroboración y prueba el comportamiento. [NIST SP 800-53A Rev. 5, §2.3 y apéndice C](https://csrc.nist.gov/pubs/sp/800/53/a/r5/final).
