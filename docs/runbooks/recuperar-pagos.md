# Recuperar la base de pagos y pedidos

El operador fija y registra un objetivo máximo de pérdida de datos (RPO) y
tiempo de recuperación (RTO), según los cobros y entregas que la tienda pueda
reconstruir. Programa copias automáticas con frecuencia suficiente para el RPO,
cifrado y credenciales distintas. Mantén una copia aislada. Incluye pedidos,
pagos, entrega, configuración recuperable y migraciones del despliegue.

1. Activa la recuperación desde el
   [plan de incidentes](respuesta-a-incidentes.md). Pausa nuevos cobros y
   trabajadores de entrega. Mantén el receptor si puede operar de forma
   consistente, o coordina reintentos y conciliación. Conserva el estado dañado
   para diagnóstico y registra el corte.
2. Restaura en una rama aislada de Neon o una base desechable. Verifica origen,
   fecha e integridad de la copia, versión de esquema, restricciones y rol
   efectivo. Usa cuentas de pruebas sin acceso al webhook ni a la entrega
   de producción. Una rama con datos reales conserva sus restricciones.
3. Confronta el intervalo posterior al corte con consultas autenticadas de pey,
   el banco, los pedidos y el registro externo de entrega. Una copia antigua
   puede reabrir pedidos cobrados, perder incidencias o reemitir entregas.
   Reconcilia ausencias y discrepancias, conserva los acuses comprobados y
   entrega únicamente con deduplicación durable por pedido.
4. Exige aprobación del operador y del responsable de la tienda con el cotejo
   documentado y los flujos mínimos en verde. Reabre primero con una operación
   controlada. Comunica corte, alcance, estado y hora de la siguiente
   actualización a soporte, tienda y proveedores afectados. Coordinación
   aprueba avisos públicos; identifica pérdida residual y acciones pendientes.

## Ensayo de restauración

Ejecuta trimestralmente y después de cambios de esquema, alojamiento o
respaldo. Desde un cliente autorizado apunta `pg_restore --single-transaction
--no-owner --dbname <destino-de-pruebas> respaldo.dump` a la rama aislada.
Espera salida exitosa y cero filas en el siguiente control de duplicados.

```sql
SELECT order_id, count(*)
FROM pagaqr_confirmations
GROUP BY order_id
HAVING count(*) > 1;
```

Comprueba también la unicidad por transacción y el enlace de confirmaciones
con intentos y entregas
(`packages/postgres/migrations/001_initial.sql:28`,
`packages/postgres/migrations/002_lifecycle.sql:19`).
En la copia, simula un aviso repetido, uno perdido y una entrega ya realizada.
Espera una sola confirmación, conciliación del pago omitido y ninguna
repetición del efecto. Registra tiempo, pérdida observada, evidencia y
responsable de cada corrección. Retira el destino aislado al cerrar el ensayo.
