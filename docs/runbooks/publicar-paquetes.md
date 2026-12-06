# Empaquetar y publicar por etapas

## Preparar las versiones

Changesets versiona cada paquete por separado. El changelog general lleva la
0.3.0 del repositorio. Los manifiestos de paquete conservan su versión propia.
Usa siempre versiones `0.x`. Antes de elegir una versión, consulta npm para
evitar colisiones. `pagaqr@0.0.1` ya está en el registro.

```powershell
pnpm exec changeset
pnpm exec changeset status
pnpm exec changeset version
pnpm install --lockfile-only --ignore-scripts
```

Revisa el diff de Changesets y la actualización del lockfile. Aplica los
controles y acredita el SHA en GitHub. La guarda del workflow exige un
`pagaqr-ci-required` exitoso para ese SHA. Mantén los esqueletos en `0.0.0`
hasta que entreguen sus implementaciones. [Versionado con Changesets](https://github.com/changesets/changesets/blob/main/site/guide/versioning-and-publishing.md).

## Verificar lo que se entrega

Cada paquete ejecuta `prepack`. El empaquetado incluye README, LICENSE,
NOTICE y las entradas de `exports` y `bin`. Postgres incorpora sus
migraciones y Check el OpenAPI fijado. El verificador examina los
manifiestos extraídos y exige que las dependencias hayan salido de los
protocolos del workspace.

```powershell
pnpm exec vitest run --project pey-capture tools/pey-capture/test/integration/capture-receiver.test.ts -t 'keeps capture code and migrations out of every public tarball'
```

El caso ejecuta `pnpm pack` sobre todos los miembros publicables. Para
preparar los mismos bytes que usa release con una versión autorizada:

```powershell
pnpm exec jiti tools/public-pack.ts NOMBRE VERSION_0_X SALIDA_LOCAL
```

Confirma `package.tgz` y `package.tgz.sha256` en un directorio vacío.
La orden rechaza `0.0.0` y versiones mayores o iguales a `1.0.0`.

## Configurar revisión y confianza

Jorge crea el ambiente GitHub `npm-staging` en el repositorio público.
Define revisores que puedan aprobar en pareja, **Prevent self-review**,
bypass de administradores desactivado y **Selected branches and tags**
limitado a `main`. Revisa que la URL del repositorio npm coincida con
`pagaqr/pagaqr` y que el GitHub runner sea hospedado por GitHub.
[Protección de ambientes](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments).

Para un nombre nuevo que aún carece de configuración, Jorge prepara su
tarball y lo sube desde una sesión npm apta para la primera publicación.
Confirma el scope y sus permisos antes de este paso. Usa `npm stage list`
para localizar el ID y aprueba con 2FA. Ese arranque habilita la página de
Trusted publishing del paquete. [Publicación por etapas](https://docs.npmjs.com/staged-publishing/).

```powershell
npm stage publish SALIDA_LOCAL/package.tgz --access public
npm stage list
npm stage approve ID_STAGE
```

En **npmjs.com → Package → Settings → Trusted publishing**, registra GitHub
Actions con propietario `pagaqr`, repositorio `pagaqr`, archivo `release.yml`,
ambiente `npm-staging` y permiso de stage. Deja desactivado `npm publish`
directo. Configura la relación cuando se vaya a validar dentro de su ventana
de activación. [Trusted publishing de npm](https://docs.npmjs.com/trusted-publishers/).

## Ejecutar una etapa aprobada

Verifica el SHA verde y el orden de dependencias. Registra primero los
paquetes de los que dependen las demás versiones de la tanda. Solicita
el stage desde `main` con un nombre y una versión exactos.

```powershell
gh workflow run release.yml --ref main -f package=NOMBRE -f version=VERSION_0_X --repo pagaqr/pagaqr
gh run list --workflow release.yml --event workflow_dispatch --limit 1 --repo pagaqr/pagaqr
```

El revisor coteja SHA y el tarball del job de preparación y autoriza
`npm-staging`. El job OIDC verifica SHA-256 y ejecuta `npm stage publish`
con procedencia. Conserva el ID de stage, la huella y el SHA. Jorge
revisa la etapa y decide su aprobación interactiva con 2FA.

```powershell
npm stage list
npm stage view ID_STAGE
npm stage approve ID_STAGE
npm view NOMBRE@VERSION_0_X version dist.integrity
```

## Verificar y completar una versión

En un proyecto desechable, instala la versión exacta con `npm install --ignore-scripts pagaqr@<versión>` y ejecuta `npm audit signatures`. Consulta el paquete y versión con `npm view pagaqr@<versión> --json`. Comprueba que npm suministra atestación, que el origen es `pagaqr/pagaqr`, que el flujo es `.github/workflows/release.yml` y que el commit coincide con el que produjo el tarball. En GitHub, comprueba runner hospedado y el ambiente revisor `npm-staging`. Repite con el nombre exacto de cada paquete con scope. [Verificar procedencia en npm](https://docs.npmjs.com/viewing-package-provenance/).

### Mantenimiento de dependencias

El CI conserva un reporte de los repositorios revisados para las dependencias
directas y los *peers* de las aplicaciones y los paquetes. Incluye la última
actividad observada, el resultado y el SHA-256 del lockfile. Los orígenes sin
aprobar y los repositorios archivados o deshabilitados fallan en ese job.
Una consulta inconclusa o más de un año sin actividad pide revisión.

El reporte complementa el SBOM y el inventario transitivo de la versión.
Revisa ambos antes de aprobar. `server-only` sigue sin un repositorio
verificable en los metadatos de su publicación. Una entrada sin evidencia
de mantenimiento conserva ese estado en el reporte.

### Firmas del registro antes de instalar

El job de lint ejecuta `pnpm audit signatures` contra el lockfile antes de
instalar. Una firma ausente, inválida o una auditoría incompleta detiene el
job requerido. Consulta el artefacto `pagaqr-registry-signatures-<sha>` y
coteja su decisión, el SHA de origen y la huella del lockfile antes de
aprobar. Para validar el origen de un paquete publicado por PagaQR,
consulta la atestación de su versión.
[Firmas del registro de npm](https://docs.npmjs.com/about-registry-signatures/).

Después de la aprobación de la versión en npm, ejecuta `gh workflow run release.yml --ref main -f operation=finalize -f package=<paquete> -f version=<versión> -f source_run=<corrida-de-stage>`. El job coteja el tarball revisado con la versión pública y la atestación verificada. La etiqueta lleva el nombre y versión del paquete y apunta al SHA original. El GitHub Release incluye notas de Changesets, tarball, huellas, SBOM, evidencia de gates y procedencia. Si falta aprobación, la versión pública o su evidencia, el job termina antes de crear la etiqueta.

El SBOM lista el grafo de dependencias de producción resuelto para ese paquete. El manifiesto conserva los rangos de peers que debe resolver la tienda. Para documentar una vulnerabilidad que no afecta en el despliegue, emite un VEX con identificador del componente y versión, estado `not_affected`, justificación comprobable, responsable y fecha de revisión. Acompaña el VEX con el SBOM del artefacto al que aplica.

El artefacto `dependency-inventory.json` coteja cada componente de producción,
incluidos los transitivos, con la versión y el origen que resolvió el
lockfile. `pagaqr-project` identifica un paquete mantenido en el workspace.
`upstream-unverified` indica que el repositorio conoce el origen y la versión
y que el estado de soporte se debe verificar con el proveedor antes de
publicar. Conserva ese cotejo junto con el SBOM.

Recupera la evidencia de una versión con la etiqueta exacta del GitHub
Release y coteja `gate.json`, `release.json` y `package.tgz.sha256` contra el
SHA de la etiqueta. El paso de finalización rechaza evidencia de una
corrida de CI o CodeQL de otro commit. Conserva el ID y la decisión de
aprobación de npm en el expediente de publicación.
