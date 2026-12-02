# Cómo contribuir

Gracias por tu interés en PagaQR.

## Antes de empezar

1. Lee [CLAUDE.md](CLAUDE.md): sus reglas aplican a personas y agentes.
2. Instala con `pnpm install --frozen-lockfile` y comprueba que
   `pnpm verify` pasa en tu máquina.

## Cambios

- Toda contribución entra bajo la [licencia Apache-2.0](LICENSE) del proyecto.
- Cada cambio de comportamiento llega con su prueba, escrita antes de la
  implementación, y con la mutación que la pondría en rojo.
- Un cambio que debilite un control de seguridad (verificación de firma,
  cotejo del monto, confirmación única) no se acepta.
- `pnpm verify` en verde antes de abrir el PR.

## Developer Certificate of Origin (DCO)

Usamos el [DCO 1.1](https://developercertificate.org/) en lugar de un CLA. Al
contribuir certificas que tienes derecho a enviar tu trabajo bajo la licencia
del proyecto. Firma cada commit con:

```bash
git commit -s
```

que añade la línea `Signed-off-by: Tu Nombre <tu@correo>`.
