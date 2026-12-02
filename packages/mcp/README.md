# @pagaqr/mcp

Servidor MCP local de diagnóstico para una tienda PagaQR.

Configura tu cliente MCP para lanzar el binario instalado por stdio. Indica el directorio de la tienda y la URL pública exacta del webhook de producción.

```sh
pagaqr-mcp --project /ruta/a/tienda --webhook-url https://tienda.example.com/api/pagaqr/webhook
```

Si omites `--project`, usa el directorio de trabajo del proceso. Si omites `--webhook-url`, la herramienta reporta `not_configured`. La URL que entrega debe ser la que tú confirmaste para producción. Usa HTTPS, un nombre de host y la ruta pública, sin credenciales, consultas ni fragmentos.

- `diagnose_installation` indica qué paquetes oficiales están declarados y cuáles tienen metadatos instalados en el `node_modules` de ese proyecto. Devuelve nombres y estados fijos en JSON.
- `canonical_webhook_url` devuelve el endpoint configurado al iniciar como dato JSON.

Las herramientas reciben cero argumentos. La lectura se limita a `package.json` y a los manifiestos de los paquetes oficiales bajo `node_modules`. La ejecución usa stdio y lectura local. El operador configura el webhook en el portal de pey.

- **Responsable:** carril B.
