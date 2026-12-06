# @pagaqr/mcp

Servidor MCP local de diagnóstico e instalación asistida para una tienda PagaQR.

En este corte, compila el MCP desde el repositorio y configura tu cliente
para lanzar `packages/mcp/dist/cli.js` con Node por `stdio`. Usa una ruta
absoluta al ejecutable. El binario de la tienda instalada se llama
`pagaqr-mcp`. [Instalación desde el repositorio](../../README.md#con-el-mcp).

Indica el directorio de la tienda y, si quieres consultar la configuración
de producción, indica la URL pública exacta del webhook.

```sh
pagaqr-mcp --project /ruta/a/tienda --webhook-url https://tienda.example.com/api/pagaqr/webhooks/pey
```

Si omites `--project`, usa el directorio de trabajo del proceso. Si omites `--webhook-url`, la herramienta reporta `not_configured`. La URL que entrega debe ser la que tú confirmaste para producción. Usa HTTPS, un nombre de host y la ruta pública, sin credenciales, consultas ni fragmentos.

- `diagnose_installation` indica qué paquetes oficiales están declarados y cuáles tienen metadatos instalados en el `node_modules` de ese proyecto. Devuelve nombres y estados fijos en JSON.
- `canonical_webhook_url` devuelve el endpoint configurado al iniciar como dato JSON.

Las herramientas de diagnóstico reciben cero argumentos. La lectura se limita a `package.json` y a los manifiestos de los paquetes oficiales bajo `node_modules`. La ejecución usa stdio y lectura local. El operador configura el webhook en el portal de pey.

El servidor fija la ruta real del proyecto al iniciar, incluso si la ruta pasa por un enlace. Si el cliente arranca Node con `--permission`, resuelve las rutas reales antes de iniciar el proceso y usa esas rutas en sus concesiones y en `--project`. El modo de instalación también necesita permiso de escritura en la raíz real del proyecto y permiso de lectura para el árbol de instalación del MCP, que contiene la plantilla y sus dependencias. Incluye las rutas reales de las dependencias enlazadas.

## Captura humana en desarrollo

Habilita las herramientas del instalador al lanzar el servidor con
`pagaqr-mcp --install --project /ruta/a/tienda`. `local_key_capture` entrega
una instrucción fija. Ejecuta el comando tú, en la raíz de la tienda, en una
terminal interactiva:

```sh
pagaqr-capture
pagaqr-capture --webhook
```

Si compilaste desde el clon, ejecuta los equivalentes con la ruta absoluta
a `packages/mcp/dist/capture-cli.js` desde la terminal de la tienda.

```sh
node /ruta/a/pagaqr/packages/mcp/dist/capture-cli.js
node /ruta/a/pagaqr/packages/mcp/dist/capture-cli.js --webhook
```

El primero guarda `PEY_API_KEY` y el segundo `PEY_WEBHOOK_SECRET`. Escribe
un solo valor en la entrada oculta y pulsa Enter. Ctrl+C cancela la captura.
Usa un repositorio donde `.env.local` esté ignorado. La captura conserva
otras variables y rechaza una variable ya declarada. En Unix restringe los
permisos del archivo a 0600. En Windows usa un directorio cuya ACL controles.

Escribe la llave de pey y el secreto del webhook únicamente en la terminal
local. Deja ambos fuera del chat, de mensajes y de argumentos del comando.
Protege el portapapeles y las transcripciones del emulador. Mantén
`.env.local` fuera del índice y limita el acceso directo del asistente a
ese archivo. En producción, el operador carga ambos valores directamente
en las variables del despliegue.

## Catálogo y preparación de la tienda

Con `--install`, `installation_catalog` muestra las versiones y el estado de cada combinación. El perfil `next-postgres` prepara Next App Router, React y PostgreSQL con las versiones exactas del workspace. Las combinaciones publicadas se listan cuando se validen. Las versiones internas de desarrollo del perfil aún no corresponden a una instalación desde npm.

Llama a `apply_installation_template` con `{"profile":"next-postgres"}`. Crea `pagaqr-installation/` con una tienda Next y PostgreSQL, el checkout real `@pagaqr/checkout-react`, la CSP con nonce y las rutas de la demo. Incluye el catálogo de ejemplo, el carrito, la página del pedido y la cronología. La carpeta debe estar libre. Se conservan el manifiesto y el archivo local de entorno del proyecto original.

Sigue el README de la tienda generada para instalar sus paquetes desde la misma revisión, preparar PostgreSQL y arrancar. Ejecuta la captura desde la carpeta generada para que Next lea su `.env.local`. En el entorno de prueba, la tienda usa `PEY_WEBHOOK_SECRET` de la captura cuando `PEY_WEBHOOK_SECRETS` está ausente. En producción, configura la lista plural en el desplegador y registra `/api/pagaqr/webhooks/pey` en pey.

Aplica la plantilla desde un proyecto local cuyos permisos de escritura controles. Las comprobaciones de identidad del directorio protegen contra sustituciones entre llamadas. Durante la aplicación, mantén la raíz bajo control del operador. Si un fallo de disco impide comprobar la identidad de una entrada, el instalador detiene la operación y conserva esa entrada para que la revises antes de volver a aplicar el perfil.

- **Responsable:** carril B.

## Procedencia de los paquetes

Consulta la [guía de verificación de versiones](https://github.com/pagaqr/pagaqr/blob/main/docs/runbooks/publicar-paquetes.md#verificar-y-completar-una-versión) para cotejar con npm las firmas, el flujo de release y el commit de una versión exacta.

## Bitácora local de invocaciones

Agrega `--audit-log` cuando autorices escribir en la raíz del proyecto. Esto registra fecha, herramienta conocida y resultado en `.pagaqr-invocations.jsonl`. Configura el archivo como ignorado y rota o archiva la bitácora antes de que llegue a 1 MiB. El modo de diagnóstico por defecto conserva su permiso de solo lectura.

## Aviso de la tienda instalada

El catálogo marca `privacyNotice: merchant_configuration_required`. Completa las cinco variables `PAGAQR_PRIVACY_*` de la tienda generada y revisa el aviso con la [guía del checkout](https://github.com/pagaqr/pagaqr/blob/main/docs/compliance/privacidad-del-checkout.md). La tienda publica su propio aviso y exige su versión para el push.

## Asistente de instalación para personas

Cuando se publique `pagaqr-setup`, [verifica la procedencia](../../docs/runbooks/publicar-paquetes.md#verificar-y-completar-una-versión) de esa versión.
En la raíz de la tienda, ejecuta en tu terminal

```sh
npx -y -p @pagaqr/mcp pagaqr-setup
```

Captura con entrada oculta la llave de pey, el token de Vercel y la URL de
dueño. Con tu confirmación, registra la cuenta bancaria, prepara el rol de
aplicación, migra, carga en Vercel las variables de la tienda y verifica.
El alta de la cuenta puede quedar pendiente de activación por pey.

El asistente de IA debe pedirte que hagas este paso. La IA se abstiene de
ejecutar el comando, escribir en la terminal y leer o pedir los secretos.
La URL de dueño y el token de Vercel se quedan en la sesión local.
Usa `--revisar` en tu terminal para consultar el estado sin aplicar cambios.
