# Acreditar el gate de GitHub por SHA

Jorge autoriza los dos pushes y habilita GitHub Actions. Usa un checkout
limpio en `main`, sincronizado con la entrega por acreditar, y sesión
autenticada de `gh` en `pagaqr/pagaqr`. Los dos commits nuevos se ejecutan
en CI y quedan fuera de la integración y de cualquier promoción.

```powershell
git switch main
git pull --ff-only
$base = git rev-parse HEAD
$stamp = Get-Date -Format yyyyMMddHHmmss
git switch -c "verify-ci-green-$stamp" $base
git commit --allow-empty -m 'chore(ci): acreditar verde por SHA'
$green = git rev-parse HEAD
git push -u origin HEAD
git switch -c "verify-ci-red-$stamp" $base
```

Agrega la prueba de contraste únicamente a la segunda rama.

```powershell
@(
  'import { expect, test } from "vitest";'
  'test("demonstrates a red required gate for this commit", () => {'
  '  expect(1).toBe(2);'
  '});'
) | Set-Content test/repo/remote-ci-contrast.test.ts -Encoding utf8
git add -- test/repo/remote-ci-contrast.test.ts
git commit -m 'test(ci): acreditar rechazo por SHA'
$red = git rev-parse HEAD
git push -u origin HEAD
```

Consulta cada ejecución por SHA. Si el listado todavía está vacío, vuelve
a consultarlo al aparecer el evento `push`.

```powershell
foreach ($sha in @($green, $red)) {
  $runs = gh run list --workflow ci.yml --event push --commit $sha `
    --json databaseId,headSha,event,status,conclusion,workflowName | ConvertFrom-Json
  if ($runs.Count -ne 1 -or $runs[0].headSha -ne $sha) { throw 'Ejecucion ambigua' }
  $run = $runs[0].databaseId
  gh run watch $run
  gh run view $run --json headSha,event,jobs,conclusion
}
```

Para el SHA verde espera `conclusion: success`, ocho jobs
`pagaqr-ci-contract-*` exitosos, `pagaqr-ci-browser` exitoso y
`pagaqr-ci-required` exitoso. El log del
gate debe imprimir `Required CI jobs and executed batteries match <SHA>`.
El reporte de Chromium debe coincidir con el
[inventario de casos](../../test/setup/ci-browser-inventory.json).
El job coteja su HEAD con el SHA del evento antes de construir y al emitir
la evidencia.
En el rojo espera `conclusion: failure`, la aserción del contraste en el
job `test` y `pagaqr-ci-required` fallido con `Required CI job failed: test`.
Registra SHA, ID, evento y resultado de cada job. Confirma `eficiente` en
los logs de los servicios. Conserva ambas salidas como comprobantes.

## Correr el gate en un SHA ya empujado

Los push a `main` llevan `[skip ci]`. Antes de desplegar a Production, el SHA
de `main` necesita su gate en verde, porque `deploy-verify` lo exige
([runbook de despliegue](desplegar-la-demo.md#promoción-atada-al-sha-verificado)).
Se corre sin crear commits:

```powershell
gh workflow run ci.yml --ref main
gh run list --workflow ci.yml --event workflow_dispatch --limit 1 --json databaseId,headSha,status,conclusion
```

El `headSha` de la corrida debe ser el SHA que se despliega.
