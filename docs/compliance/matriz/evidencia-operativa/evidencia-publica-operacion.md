# Cotejo público de operación

Corte del 4 de diciembre de 2026 sobre la rama principal `25c49f0` y la
demo pública. Las consultas se limitaron a metadatos y conexiones
ordinarias sin credenciales de la demo.

## Dependencias y remediación

El empaquetado local del SDK produjo un SBOM CycloneDX 1.6 con 34
componentes. La prueba de empaquetado comprueba el SBOM de los tarballs.
El cotejo de existencia corresponde al artefacto local, con publicación
por versión pendiente. [Criterio de SBOM de Scorecard](https://github.com/ossf/scorecard/blob/main/docs/checks.md#sbom).

Dependabot devolvió cero alertas abiertas y marcó resuelta la de KaTeX.
CodeQL devolvió cero abiertas y cuatro resueltas. La auditoría del
lockfile no reportó vulnerabilidades en ningún nivel. Dependabot opera
con cadencia semanal y el CI exige el gate de dependencias. La observación
corresponde a este corte. [CI de main](https://github.com/pagaqr/pagaqr/actions/runs/47470571182).

## Historial del repositorio

La regla 28673288 protege la rama predeterminada contra borrado y avance
forzado. Su excepción administrativa se restringe a PR. La regla 28722305
protege las etiquetas de paquete contra actualización y borrado y carece
de excepciones. El cotejo se limita a la conservación vigente del historial.

## Análisis y divulgación

Las alertas 2 a 5 de CodeQL quedaron corregidas tras integrar el PR #12.
El análisis automatizado y el CI del corte actual concluyeron en verde.
[Corrección del PR #12](https://github.com/pagaqr/pagaqr/pull/12).

La [revisión pública del incidente de dependencias](../../../security/revision-de-controles.md#revisión-de-un-hallazgo-verificado)
identifica el aviso de KaTeX, su efecto y la corrección del lockfile.
La publicación corresponde a la documentación del proyecto.

## Preferencia de TLS en la demo

La negociación sin forzar versión eligió TLS 1.3 y validó el certificado.
La comprobación de versiones permitidas consta en la
[atestación del operador](atestacion-operativa-demo.md).
[Vercel documenta la preferencia de TLS 1.3](https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography).

TLS 1.2 seleccionó AES-128-GCM al ofrecer AES-128 y AES-256 en dos órdenes.
AES-256-GCM se negoció al ofrecerse por separado. Se acreditan suites
modernas en las conexiones observadas. La preferencia de la suite más
fuerte sigue pendiente. [Política de suites de Vercel](https://vercel.com/changelog/deprecating-the-dhe-cipher-suite-for-tls-connections).

## Respuesta del receptor en el borde

La página y la ruta del receptor devolvieron 308 al consultarlas por HTTP.
Vercel impone la redirección HTTP a HTTPS en el CDN sin opción de
desactivarla en el proyecto. [Cifrado y TLS de Vercel](https://vercel.com/docs/cdn-security/encryption).
Por HTTPS, el receptor devolvió 405 para HEAD y anunció POST como método.
La [guía del receptor del SDK](../../../../packages/pagaqr/README.md#rutas-http)
exige el destino HTTPS canónico y detener HTTP antes de que el cuerpo del
aviso llegue a la aplicación.
