# Aislamiento de las bases de datos en las pruebas

> Cómo se aíslan las bases de datos de prueba en las baterías de persistencia.
>
> **Última actualización:** 2026-12-02

---

## Reglas

- **Base real, nunca un doble,** para acreditar las garantías de persistencia:
  confirmación única, deduplicación de avisos, restricciones únicas y rollback
  conjunto.
- **Una base exclusiva por worker** (o un prefijo de tablas, en DynamoDB), con
  las migraciones reales aplicadas. Las pruebas de concurrencia conectan dos o
  más clientes a **su mismo** espacio.
- **Cada árbol de trabajo** (carril) usa su propio proyecto de Compose y su
  propia `DATABASE_URL`, en otro puerto: dos carriles nunca comparten estado.
- **Nunca contra datos de producción** ni de la demo desplegada: el setup
  verifica el destino antes de aprovisionar.
- **Ninguna transacción exterior** envuelve la prueba: alteraría el
  comportamiento que se quiere observar.

## Motores

| Motor | Aislamiento |
| --- | --- |
| PostgreSQL 19.0 | Base por worker; plantilla migrada cuando los permisos lo admitan |
| MySQL 9.7.4 LTS | Base InnoDB por worker |
| MongoDB 9.0.8 | Base por worker en un *replica set* (las transacciones lo exigen) |
| DynamoDB Local 3.3.2 | Prefijo de tablas por worker, esperando el estado `ACTIVE` |

En el CI, cada motor corre como servicio del job. En local, con Compose y el
perfil `ligero`: un motor por corrida.

## PostgreSQL, hoy

- **El servidor:** `test/compose.postgres.yaml` levanta PostgreSQL 19.0 en
  `127.0.0.1:55432`, con el proyecto `pagaqr-main`. Otro árbol de trabajo usa el
  mismo fichero con `PAGAQR_COMPOSE_PROJECT` y `PAGAQR_PG_PORT` propios, y apunta
  `PAGAQR_TEST_DATABASE_URL` a su puerto.
- **La base:** `isolatedDatabase()` ([postgres.ts](setup/postgres.ts)) crea una
  base `pagaqr_test_<proceso>_<aleatorio>` por archivo de prueba y la borra al
  terminar. Antes de crear nada exige un host de loopback y un nombre que empiece
  con `pagaqr_test`. Si el servidor no responde, la batería falla con un mensaje
  claro; nunca se salta.
- **La concurrencia** se prueba con varias conexiones a esa misma base. Una
  conexión de la prueba retiene el bloqueo de una fila. Cada operación se lanza
  solo cuando la anterior aparece esperando un bloqueo en `pg_stat_activity`,
  así que el intercalado no depende de temporizadores.
- **El rol de aplicación:** la suite de contrato corre también con un pool que
  conecta como ese rol (`-c role=…`). La fábrica comprueba `current_user` antes
  de empezar.
