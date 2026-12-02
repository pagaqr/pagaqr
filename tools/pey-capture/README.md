# pey-capture

Sonda privada para un cobro supervisado con pey. El receptor Fetch escucha
`POST /api/pey-capture` y limita la lectura a 64 KiB. Verifica la firma sobre
los bytes crudos y guarda un sobre cifrado en PostgreSQL antes de responder.
El aviso en claro se usa en memoria para verificar y cifrar. La llave privada
pertenece a la campaña y queda fuera del receptor.

La transacción guarda un sobre por ID de aviso. Las reentregas se registran
con su hora y resultado. Un cuerpo distinto con el mismo ID se registra como
anomalía y conserva el primer sobre.

El despliegue y el acceso de los operadores se preparan con el
[runbook de campaña](../../docs/runbooks/campana-captura-pey.md). Antes de
cualquier cobro, comparte el [aviso simplificado](../../docs/runbooks/aviso-privacidad-captura-pey.md)
y registra el consentimiento expreso de cada participante.

## Pruebas locales

Usa únicamente PostgreSQL de pruebas. Para el worktree del carril B, levanta
el servicio en el puerto 55433 y reserva la corrida de la batería.

```powershell
$env:PAGAQR_COMPOSE_PROJECT = 'pagaqr-carril-b'
$env:PAGAQR_PG_PORT = '55433'
docker compose -f test/compose.postgres.yaml up -d --wait
$env:PAGAQR_TEST_DATABASE_URL = 'postgres://pagaqr:pagaqr-test@127.0.0.1:55433/pagaqr_test'
$env:TEST_PROFILE = 'ligero'
pnpm exec vitest run --project pey-capture --project pey-capture-offline
```

- **Responsable (ver `docs/development/carriles.md`):** carril B.
