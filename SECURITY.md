# Política de seguridad

PagaQR maneja la integración de pagos de una tienda, así que tomamos en serio
cualquier reporte.

## Cómo reportar una vulnerabilidad

**Reporta en privado** con el
[reporte privado de vulnerabilidades de GitHub](https://github.com/pagaqr/pagaqr/security/advisories/new).
Si el formulario no está disponible, escribe a `pagarqr@gmail.com`. Incluye
lo siguiente y usa datos sintéticos para reproducir el problema.

- La versión o el commit afectado.
- Los pasos para reproducirlo.
- El impacto que observas. Por ejemplo, un pedido confirmado sin pago, una
  doble entrega o una llave expuesta.

Respondemos en un máximo de 72 horas y te mantenemos al tanto hasta la
corrección.

## Escaneo al contribuir

Instala Gitleaks y, desde tu repositorio Git, habilita el hook versionado.
Si ya configuraste hooks propios, integra el escaneo con ellos antes de
cambiar esta ruta.

```sh
git config --local core.hooksPath .githooks
```

El hook escanea los cambios preparados. Instala Gitleaks antes de crear
commits. El hook rechaza el commit si el ejecutable falta. El job `secret-scan` escanea en CI todo el
historial accesible y queda incluido en `pagaqr-ci-required`.

## Alcance

Entra el código de este repositorio y los paquetes publicados bajo `pagaqr` y
`@pagaqr/*`. La seguridad de la autorización del pagador, la liquidación y la
firma del aviso de pago corresponde a los bancos, a Banco de México y a pey;
repórtalos directamente a ellos.

## Versiones soportadas

Mientras el proyecto esté en `0.x`, solo la última versión publicada recibe
correcciones de seguridad.

Antes de instalar un artefacto publicado, contrasta la [procedencia y firmas de su versión exacta](docs/runbooks/publicar-paquetes.md#verificar-y-completar-una-versión).
