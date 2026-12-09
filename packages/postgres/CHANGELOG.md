# @pagaqr/postgres

## 0.8.0

### Minor Changes

- La migración 011 impide que el historial de un cobro retroceda, también con
  SQL directo: el estado del intento solo avanza, una cancelación y un
  `charge_id` no se deshacen, y el acuse de una entrega se escribe una sola
  vez. El README recomienda `query_timeout` en el pool, porque el servidor no
  acota una consulta enviada a una base que dejó de responder.

### Patch Changes

- Updated dependencies
  - pagaqr@0.8.0

## 0.7.0

### Minor Changes

- Preparar el corte público del SDK, los adaptadores, el checkout, Check y el
  asistente de instalación. Empacar cada artefacto con licencia, aviso de
  atribución e inventario de dependencias.

### Patch Changes

- Updated dependencies
  - pagaqr@0.7.0
