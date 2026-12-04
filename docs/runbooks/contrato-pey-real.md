# Contrato supervisado con pey real

## Preparación de Jorge

Haz público `pagaqr/pagaqr` antes de cargar credenciales. En GitHub abre
**Settings → Environments → New environment** y crea `pey-contract`.
Agrega a Jorge y Erasmo o a otro revisor independiente en **Required reviewers**.
Activa **Prevent self-review**. Deshabilita el bypass de administradores.
En **Deployment branches and tags** selecciona únicamente la rama `main`
mediante **Selected branches and tags**. El ambiente queda sin reglas de tags.
[Reglas de ambientes de GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments).

El workflow pide el ambiente al despacharse manualmente desde `main`.
Las credenciales viven en **Environment secrets**. El CI ordinario y los
jobs de pull request corren con el simulador.

## Correr el contraste

1. Revisa el SHA del adaptador y del webhook con quienes supervisan.
   Registra consentimientos y completa un cobro CoDi supervisado de $0.01 MXN
   según el [runbook de la campaña](campana-captura-pey.md). El operador paga
   antes del despacho. El workflow comprueba una transacción existente
   mediante GET autenticado al host fijo de pey.
2. Carga la llave dedicada y el identificador de la transacción aprobada en
   los secretos del ambiente. `gh` solicita el valor sin incluirlo en la orden.

   ```powershell
   gh secret set PEY_API_KEY --env pey-contract --repo pagaqr/pagaqr
   gh secret set PEY_TEST_TRANSACTION_ID --env pey-contract --repo pagaqr/pagaqr
   gh workflow run pey-contract.yml --ref main --repo pagaqr/pagaqr
   gh run list --workflow pey-contract.yml --event workflow_dispatch --limit 1 --repo pagaqr/pagaqr
   ```

3. El revisor que no inició la ejecución coteja el SHA y aprueba el job
   `pagaqr-protected-pey-contract`. Espera `success` y la línea
   `Confirmed supervised CoDi payment matches the one-cent contract`.
   Registra el SHA y el ID de ejecución. La consulta individual acredita
   estado, canal, moneda y monto de la transacción supervisada.

   ```powershell
   gh run watch ID_EJECUCION --exit-status --repo pagaqr/pagaqr
   gh run view ID_EJECUCION --json headSha,event,jobs,conclusion --repo pagaqr/pagaqr
   ```

4. Retira el identificador del ambiente, revoca la llave dedicada cuando
   termine su uso y retira el secreto. Guarda los comprobantes de captura,
   redacción y re-firma sintética según el runbook. Repite cuando cambien
   el adaptador o el receptor.

   ```powershell
   gh secret delete PEY_TEST_TRANSACTION_ID --env pey-contract --repo pagaqr/pagaqr
   gh secret delete PEY_API_KEY --env pey-contract --repo pagaqr/pagaqr
   ```

La corrida programada entra al mismo entorno protegido. El revisor comprueba que exista una transacción supervisada vigente antes de aprobar. La verificación solo consulta esa transacción. Cuando falte evidencia autorizada, conserva el requisito como pendiente y programa el siguiente contraste supervisado.
