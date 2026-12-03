# @pagaqr/mcp

Servidor MCP local de diagnóstico e instalación asistida para una tienda PagaQR.

Configura tu cliente MCP para lanzar el binario instalado por stdio. Indica el directorio de la tienda y la URL pública exacta del webhook de producción.

```sh
pagaqr-mcp --project /ruta/a/tienda --webhook-url https://tienda.example.com/api/pagaqr/webhook
```

Si omites `--project`, usa el directorio de trabajo del proceso. Si omites `--webhook-url`, la herramienta reporta `not_configured`. La URL que entrega debe ser la que tú confirmaste para producción. Usa HTTPS, un nombre de host y la ruta pública, sin credenciales, consultas ni fragmentos.

- `diagnose_installation` indica qué paquetes oficiales están declarados y cuáles tienen metadatos instalados en el `node_modules` de ese proyecto. Devuelve nombres y estados fijos en JSON.
- `canonical_webhook_url` devuelve el endpoint configurado al iniciar como dato JSON.

Las herramientas de diagnóstico reciben cero argumentos. La lectura se limita a `package.json` y a los manifiestos de los paquetes oficiales bajo `node_modules`. La ejecución usa stdio y lectura local. El operador configura el webhook en el portal de pey.

El servidor fija la ruta real del proyecto al iniciar, incluso si la ruta pasa por un enlace. Si el cliente arranca Node con `--permission`, resuelve las rutas reales antes de iniciar el proceso y usa esas rutas en sus concesiones y en `--project`. El modo de instalación también necesita permiso de escritura en la raíz real del proyecto.

## Captura humana en desarrollo

Habilita las herramientas del instalador al lanzar el servidor con
`pagaqr-mcp --install --project /ruta/a/tienda`. `local_key_capture` entrega
una instrucción fija. Ejecuta el comando tú, en la raíz de la tienda, en una
terminal interactiva:

```sh
pagaqr-capture
pagaqr-capture --webhook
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

Llama a `apply_installation_template` con `{"profile":"next-postgres"}`. Crea `pagaqr-installation/` con el montaje para rutas Fetch, la referencia de variables y el punto de enlace para el componente de checkout. La carpeta debe estar libre. El servidor verifica las dependencias declaradas de PagaQR contra el catálogo, conserva el manifiesto y el archivo local de entorno, y solo escribe los archivos de ese directorio. El integrador instala las dependencias y termina el cableado.

Aplica la plantilla desde un proyecto local cuyos permisos de escritura controles. Las comprobaciones de identidad del directorio protegen contra sustituciones entre llamadas. Durante la aplicación, la raíz debe quedar bajo control del operador.

- **Responsable:** carril B.
