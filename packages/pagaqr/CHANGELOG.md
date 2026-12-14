# pagaqr

## 0.8.1

### Patch Changes

- Cada cobro por QR o al celular manda a pey un `numRef` aleatorio de siete
  dígitos. Sin él, pey ponía «0» en todos. No lleva datos personales y no se
  usa para cotejar el pago.

## 0.8.0

### Minor Changes

- `createPagaqr` se niega a arrancar con `insecure_tls` cuando
  `NODE_TLS_REJECT_UNAUTHORIZED=0`, antes de consultar la cuenta. Con esa
  variable, la llave de pey viajaba a cualquier servidor con certificado
  autofirmado. El README instala desde npm.

## 0.7.0

### Minor Changes

- Preparar el corte público del SDK, los adaptadores, el checkout, Check y el
  asistente de instalación. Empacar cada artefacto con licencia, aviso de
  atribución e inventario de dependencias.
