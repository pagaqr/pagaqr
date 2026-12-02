# Aislamiento de las bases de datos en las pruebas

> Cómo se aíslan las bases de datos de prueba. Aplica a las baterías de
> persistencia en cuanto existan.
>
> **Última actualización:** 2026-12-01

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
