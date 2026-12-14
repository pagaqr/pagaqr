# @pagaqr/mcp

## 0.8.3

### Patch Changes

- La tienda generada instala `pagaqr` 0.8.1, que manda una referencia numérica
  propia en cada cobro.

## 0.8.2

### Patch Changes

- La tienda generada instala `@pagaqr/checkout-react` 0.8.1, que explica un
  cobro rechazado por pey sin darlo por vencido.

## 0.8.1

### Patch Changes

- La tienda generada publica las condiciones de entrega y el correo de
  aclaraciones del comercio: el instalador pide `PAGAQR_DELIVERY_TERMS`, el
  comprador las acepta con el pedido y, en producción, sin ellas la tienda no
  recibe pedidos. El instalador vuelve a pedir un identificador de llave de pey
  mal pegado y dice por qué, y la guía explica cómo actualizar PagaQR.

## 0.8.0

### Minor Changes

- Alinear con la 0.8.0 del SDK. El instalador instala la 0.8.0 de los paquetes
  de PagaQR.

## 0.7.1

### Fixed

- El Check de la tienda generada coteja el SQL que aplica el adaptador PostgreSQL instalado, así que detiene el build si una migración pierde la restricción de confirmación única.

## 0.7.0

### Minor Changes

- Preparar el corte público del SDK, los adaptadores, el checkout, Check y el
  asistente de instalación. Empacar cada artefacto con licencia, aviso de
  atribución e inventario de dependencias.
