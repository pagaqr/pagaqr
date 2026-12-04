# Línea base pasiva con ZAP

Ejecuta este procedimiento contra la demo que el corredor crea con PostgreSQL local desechable y pey simulado. El corredor elige puertos propios, construye Next en modo producción con variables sintéticas y cierra la demo, el simulador y el contenedor ZAP al terminar. Usa las dependencias e imágenes fijadas del proyecto.

Desde el repositorio, con el servicio local de PostgreSQL de pruebas levantado:

```sh
TEST_PROFILE=ligero pnpm exec jiti tools/zap-demo.ts ./coverage/zap
```

En PowerShell exporta `$env:TEST_PROFILE = "ligero"` antes de correr `pnpm exec jiti tools/zap-demo.ts ./coverage/zap`. Si tienes un puerto propio, configura `PAGAQR_TEST_DATABASE_URL` a la base local de pruebas correspondiente. Docker Desktop usa su alias del host y en Linux se usa la red del host con el proxy de ZAP en loopback.

Se observan dos peticiones en el proxy pasivo, un documento de la tienda con HTTP 200 y un aviso sintético sin firma con HTTP 401. La cola debe terminar vacía. El reporte `zap-alerts.json` registra los avisos de análisis del alcance. Revisa cada alerta antes de asignar remediación. [API de análisis pasivo de ZAP](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/api/).
