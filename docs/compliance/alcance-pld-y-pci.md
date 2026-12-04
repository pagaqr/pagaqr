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
(`packages/pagaqr/src/adapters/pey/index.ts:141`). Una tienda que opera solo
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
