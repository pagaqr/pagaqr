# Alcance PLD y PCI DSS

## Prevención de lavado

La tienda determina si realiza una actividad vulnerable conforme al art. 17
y sus umbrales. El SDK aporta pedido, referencia, transacción, importe,
confirmación e incidencias para reconstruir el pago
(`packages/postgres/migrations/001_initial.sql:28`). La tienda monta su
identificación y expediente PLD por separado.

| LFPIORPI, art. 18 | Qué implementa la tienda obligada |
| --- | --- |
| Fr. I | Identifica y verifica al cliente o usuario y guarda comprobantes. |
| Fr. II | Recaba ocupación o actividad con base en la información aplicable a la relación de negocios. |
| Fr. III | Solicita y documenta información sobre beneficiario controlador conforme al tipo de cliente. |
| Fr. IV | Custodia expediente, correspondencia y análisis por al menos diez años desde la actividad, con la excepción del art. 17, fr. XIV, y la interrupción por recurso o juicio que prevé la propia fracción. |
| Fr. VI | Presenta avisos e informes por el canal oficial. Ante indicios o sospecha presenta aviso dentro de las 24 horas conforme a las reglas aplicables, incluso si no se celebró la operación. |
| Fr. VII | Evalúa riesgos de negocio y clientes, y documenta mitigaciones. |
| Fr. VIII | Mantiene un manual interno y seguimiento de personas políticamente expuestas. |
| Fr. IX | Establece selección y capacitación anual de personal y responsables. |
| Fr. X | Opera mecanismos automatizados de monitoreo y acumulación según reglas aplicables. |

Para las fracciones VII a X revisa los plazos de entrada en vigor que fijan
las reglas de carácter general según el transitorio tercero de la reforma.
[LFPIORPI, arts. 17 y 18 y transitorios de la reforma
de 2025](responsabilidad-compartida.md#textos-de-referencia).

## Página de pago con tarjetas

El recorrido CoDi usa referencia, importe y el QR o celular
(`packages/pagaqr/src/adapters/pey/index.ts:155`). Una tienda que opera solo
ese tramo queda fuera del alcance PCI DSS de procesamiento de tarjetas por
ese flujo. En una tienda mixta, delimita con el adquirente los sistemas y
scripts del tramo de tarjetas y los que puedan afectar su seguridad,
incluida la página común, aunque también atienda CoDi.
[Alcance de PCI DSS](https://www.pcisecuritystandards.org/standards/pci-dss/).

Conforme a PCI DSS v4.0.1, requisito 6, inventaría componentes,
evalúa vulnerabilidades y cambios y aplica parches. Para 6.4.3, inventaría,
justifica y autoriza cada script de la página de pago y acredita su
integridad en el navegador. Guarda evidencia y revisa scripts propios y
de terceros en cada cambio. [PCI SSC, PCI DSS v4.0.1](https://www.pcisecuritystandards.org/document_library/).

### Comprobación de una página mixta

Para cada página de pago de la tienda, conserva un JSON de aprobación con
`page`, `headers`, `htmlSha256` y `scripts`. En cada script registra
`resource` (URL absoluta o `inline`), `integrity`, `purpose`, `owner` y
`change` (referencia al cambio aprobado). Calcula la huella del HTML revisado
y custodia el inventario separado del servidor observado.

Programa el cotejo con una captura del HTML y los encabezados recibidos por
una sesión sintética, sin datos de titulares. Guarda la captura como JSON
con `page`, `headers` y `html`. Usa nombres de encabezado en minúsculas y
selecciona en el inventario los que forman parte de la política. Corre
`node tools/checkout-asset-inventory.ts inventario.json captura.json` desde
la raíz del repositorio. Conserva la fecha y los códigos que emite.
Escala la salida 1 y revisa el cambio antes de aprobar otro inventario.

La prueba del repositorio usa un proveedor ficticio y comprueba el ámbito
de la página, la autorización de scripts y la alerta por cambio de HTML o
cabecera. En una integración real, conserva además la comprobación de SRI en
el navegador y valida la política de captura y alerta con el adquirente.

### Exportar señales y referencias de expediente

El integrador que tenga una actividad vulnerable puede llamar
`exportMerchantEvidence(selection, scope)` en el servidor. Selecciona hasta
200 pedidos por corte, con intervalo `[from, until)`. Resuelve el identificador
del comercio y la autorización desde la sesión del operador. Proporciona
`read` con el expediente autorizado de Postgres y `readDossier` con los
vínculos del expediente verificado por el propio comercio.

Vincula expediente, ocupación y beneficiario con referencias opacas a tu
archivo interno. El exportador mantiene los pagos separados del estado de
verificación del beneficiario, ignora vínculos de otro comercio y conserva
el importe, hora, referencia, huella y señales del intervalo. El resultado
sirve como insumo para monitoreo y preparación de avisos. La tienda verifica
las personas y las referencias en su expediente y presenta los avisos por
su canal autorizado.

El perfil del cotejo admite scripts con digests SHA-256, SHA-384 o SHA-512 y
URLs relativas a la página o absolutas. Captura una página sin reescritura de
la base HTML ni valores dinámicos sin normalizar.

### Selección y capacitación anual para PLD

La persona responsable de una actividad vulnerable identifica los papeles
aplicables y adopta el programa anual. Para un año calendario, registra la
referencia del plan aprobado y la versión del manual interno. Por cada
participante registra papeles, fecha y referencia de la revisión de
selección, y fecha, temas y constancia de capacitación. Usa identificadores
opacos y conserva los originales en tu expediente de personal.

Ejecuta `node tools/pld-training.ts programa.json`. El cotejo señala papeles
sin cubrir, constancias faltantes, fechas fuera del año y divergencias con
el manual vigente. El registro incluye difusión de la Ley, su normativa
secundaria y el manual. El responsable revisa y resuelve los resultados.
Para el primer periodo de actividad revisa el cómputo especial y los
plazos de las reglas generales aplicables.
[LFPIORPI, art. 18, fr. IX, y transitorios segundo y tercero, reforma DOF 16-07-2025](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPIORPI.pdf#page=17).

### Verificación en el monitor periódico

En una tienda mixta, prepara una página HTTPS pública y estable que represente
el tramo que vas a vigilar. Usa un inventario revisado en
`checkout-asset-inventory.json` y registra los encabezados de seguridad,
incluida la CSP. Mantén esta aprobación en Git, bajo revisión de cambios.
Con el workflow `production-monitor.yml` en la rama predeterminada, activa
`PAGAQR_CHECKOUT_ASSET_MONITOR=true` en las variables del repositorio.

Cada seis horas, el monitor compara la respuesta HTML y sus encabezados con el
inventario. La solicitud evita cookies, credenciales y redirecciones. La
salida contiene la hora y los códigos de hallazgo. Si hay diferencias o la
captura falla, el workflow abre un issue y enlaza la corrida. Confirma que
el responsable de la tienda recibe el aviso antes de depender de este canal.

La captura observa la respuesta HTTP de la página aprobada. En páginas con
contenido dinámico o scripts cargados después del HTML, el comercio necesita
cotejar también el contenido que finalmente recibe y ejecuta el navegador.
