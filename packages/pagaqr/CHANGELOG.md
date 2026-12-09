# pagaqr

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
