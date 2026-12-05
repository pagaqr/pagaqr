# Instalación y verificación de infraestructura

## Preparar el entorno

En un checkout limpio instala Node según `.node-version` y activa la versión
de pnpm del `packageManager` del workspace. Docker requiere Compose V2.
Usa datos sintéticos y reserva cada corrida en el registro compartido con
hora real de inicio y fin. Corre un motor a la vez. Solo el contraste de
aislamiento monta dos proyectos PostgreSQL a la vez. Construye las imágenes
una a una con el builder limitado descrito en la guía de Compose.
Corre `next build`, Docker y la instalación de tarballs en corridas
exclusivas. El arnés de mutantes reutiliza las dependencias instaladas.

```powershell
pnpm install --frozen-lockfile
$env:TEST_PROFILE = 'ligero'
pnpm lint:md
pnpm exec prettier --check .
```

Levanta el [PostgreSQL de pruebas](../../test/compose.postgres.yaml) de tu
árbol en su puerto y define `PAGAQR_TEST_DATABASE_URL` para esa instancia.
Corre `pnpm verify` sobre el árbol que vas a commitear y confirma el mismo
`git write-tree` antes y después de las pruebas.

La instalación conserva una antigüedad mínima de 1440 minutos y
`strictDepBuilds`. La guarda lee los manifiestos de todo el workspace y
admite dependencias de pago y nombres `pagaqr` únicamente dentro de sus
miembros conocidos. También inspecciona aliases npm y dependencias
empaquetadas.

## Servicios y suite común

`ci.yml` conserva el job de pruebas completo. El job de persistencia agrega
ocho celdas que cruzan Node 24.18.0 y 26.14.0 con los motores listados.
El CI declara `TEST_PROFILE=eficiente`. La orden local usa el mismo
script con perfil `ligero` y levanta un proyecto Compose efímero por celda.

| Motor | Imagen | Sonda | Contrato | Workers eficiente |
| --- | --- | --- | --- | --- |
| `postgres` | `postgres:19.0` | SELECT autenticado e identidad | Suite común como dueño y rol de aplicación | 2 |
| `mysql` | `mysql:9.7.4` | Usuario de pruebas, inserción y lectura en InnoDB | Pendiente del adaptador | 1 |
| `mongodb` | `mongo:9.0.8` | SCRAM, primario escribible de `rs0`, inserción y lectura | Suite común como usuario dueño y usuario de aplicación | 1 |
| `dynamodb` | `amazon/dynamodb-local:3.3.2` | `ListTables` firmado con credenciales ficticias, tabla ACTIVE, Put y Get | Pendiente del adaptador | 1 |

Con Node en una de las dos versiones fijadas, ejecuta una orden por reserva.

```powershell
pnpm exec jiti tools/ci-contract.ts postgres
pnpm exec jiti tools/ci-contract.ts mysql
pnpm exec jiti tools/ci-contract.ts mongodb
pnpm exec jiti tools/ci-contract.ts dynamodb
```

Cada resultado muestra SHA de HEAD, versión de Node, motor, imagen, versión
observada o estado `ACTIVE`, perfil, CPU, workers y conteos. Las credenciales
y los puertos son exclusivos de la instancia local de la celda. DynamoDB
Local acredita el protocolo del emulador. El gate exige las ocho salidas
del mismo SHA, con estado exitoso y sus conteos. La prueba en GitHub tiene
su [runbook](../runbooks/ci-por-sha.md).

Para registrar un adaptador, cambia su campo `contract: null` por el nombre
del proyecto Vitest y su archivo en el
[inventario](../../tools/ci-contract-inventory.json). Por ejemplo, para MySQL
una vez definido el proyecto con la batería `mysql`:

```json
"contract": ["mysql-integracion", "packages/mysql/test/integration/contract.test.ts"]
```

MongoDB usa `mongodb-integracion` y DynamoDB `dynamodb-integracion`, con sus
archivos equivalentes y la misma suite común. Los contratos reciben las
conexiones locales de `PAGAQR_TEST_MYSQL_URL`, `PAGAQR_TEST_MONGODB_URL` y
`PAGAQR_TEST_DYNAMODB_ENDPOINT`, respectivamente.

## Instalación de Check y relevo del simulador

En una tienda instala `pnpm add -D @pagaqr/check`. Lee la
[guía de Check](../../packages/check/README.md) y la
[plantilla de tienda](../../tools/tarball-smoke/README.md). Para reproducir
la instalación, el cobro sintético y las firmas del registro:

```powershell
pnpm exec vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/installed-shop.test.ts
```

El simulador entregó `PEY_MOCK_CONTRACT_VERSION` `0.1.0` en `933a487309fa10e4837171de385c35dfe08f35fb`.
La integración quedó en `72065e7c2c821104db32a56d4ae29d67d081417c`.
El [primer consumo del SDK](https://github.com/pagaqr/pagaqr/commit/3bd073bd0ed8004e4389ab5ff2d2e85feb821387)
deja evidencia de aceptación de la interfaz en integración. Comprueba el
caso nominal en [pey-mock-http](../../packages/check/test/integration/pey-mock-http.test.ts)
y el contrato de tipos en [pey-mock.test-d.ts](../../packages/check/test/types/pey-mock.test-d.ts).
El complemento de protocolo conserva el
[OpenAPI fijado](../../packages/check/fixtures/pey-openapi.json) (2026-10-20),
[fallas](../../packages/check/test/integration/pey-mock-failures.test.ts) y
[avisos firmados](../../packages/check/test/integration/pey-mock-webhooks.test.ts).

## Operación

- [Compose e imagen](../../tools/compose-shop/README.md).
- [Campaña y despliegue de captura](../runbooks/campana-captura-pey.md).
- [Aviso de privacidad](../runbooks/aviso-privacidad-captura-pey.md).
- [Contrato de pey real](../runbooks/contrato-pey-real.md).
- [Paquetes y publicación por etapas](../runbooks/publicar-paquetes.md).

## Controles previos a integrar y publicar

El job requerido de lint valida la firma DCO del autor en cada commit aportado por el PR y ejecuta `pnpm audit --audit-level=high`. La preparación de release vuelve a ejecutar ese análisis de dependencias antes de empacar. KaTeX es una dependencia de desarrollo del linter de Markdown. Un override acotado levanta el rango de su consumidor a la versión corregida. [Aviso del mantenedor](https://github.com/KaTeX/KaTeX/security/advisories/GHSA-238p-pmpm-9mq7).

CodeQL ejecuta el análisis de JavaScript y TypeScript en cambios de la rama principal y PR. El análisis rechaza hallazgos de seguridad de severidad 7 o mayor y el release exige un resultado verde por el SHA que prepara. Atiende los hallazgos altos y críticos antes de publicar. Registra las alertas de otra severidad para su revisión y remediación. [Severidad en GitHub](https://docs.github.com/en/code-security/how-tos/manage-security-alerts/manage-code-scanning-alerts/triage-alerts-in-pull-requests).

El job de pruebas publica la proporción de ramas ejercitadas en las fuentes TypeScript de apps, paquetes y herramientas. El piso inicial de la suite completa es 80%. El primer contraste midió 81.66% de ramas en Linux y 81.83% en Windows. El job completo no acepta un resumen vacío ni una reducción del piso respecto de la rama base.

Para dependencias, inicia la revisión dentro de 24 horas para hallazgos críticos y dentro de 7 días para altos. El criterio de liberación es resolver ambos antes de publicar. Registra responsables y fechas de atención para medios y bajos dentro de 30 y 90 días, respectivamente. Si no existe parche, documenta la mitigación y el bloqueo de publicación.
