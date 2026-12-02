# Política de seguridad

PagaQR maneja la integración de pagos de una tienda, así que tomamos en serio
cualquier reporte.

## Cómo reportar una vulnerabilidad

**No abras un issue público.** Usa el
[reporte privado de vulnerabilidades de GitHub](https://github.com/pagaqr/pagaqr/security/advisories/new)
o escribe a `pagarqr@gmail.com` con:

- la versión o el commit afectado;
- los pasos para reproducirlo;
- el impacto que observas (por ejemplo, un pedido confirmado sin pago, una
  doble entrega o una llave expuesta).

Respondemos en un máximo de 72 horas y te mantenemos al tanto hasta la
corrección.

## Alcance

Entra el código de este repositorio y los paquetes publicados bajo `pagaqr` y
`@pagaqr/*`. La seguridad de la autorización del pagador, la liquidación y la
firma del aviso de pago corresponde a los bancos, a Banco de México y a pey;
repórtalos directamente a ellos.

## Versiones soportadas

Mientras el proyecto esté en `0.x`, solo la última versión publicada recibe
correcciones de seguridad.
