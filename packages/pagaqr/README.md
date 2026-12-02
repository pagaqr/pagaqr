# pagaqr

SDK de PagaQR. Se instala en el servidor de la tienda y contiene:

- el núcleo de decisión del pago;
- los puertos, de entrada y de salida;
- las fábricas de recorridos completos;
- los adaptadores que solo usan estándares: HTTP con la API Fetch y la pasarela de pey.

- **Responsable (ver `docs/development/carriles.md`):** carril A.

## El núcleo

**Funciones puras:** no usan red, entorno ni reloj, y el tiempo entra como valor. Lo que se puede decidir y en qué orden está en [docs/architecture.md](../../docs/architecture.md#el-núcleo).

```ts
import { decidePayment, parseCentavosLiteral, validateConfig } from "pagaqr";

parseCentavosLiteral("100.00"); // { ok: true, value: 10000 }
parseCentavosLiteral("0.001"); // { ok: false, reason: "sub_cent" }

const decision = decidePayment(input, gatewayProfile);
// { kind: "confirm", transactionId, amount, alerts }
// { kind: "incident", reason: "amount_short", transactionId }
// { kind: "pending", reason: "transaction_not_paid" }

const config = validateConfig(rawConfig, gatewayProfile);
if (!config.ok) throw new Error(config.violations.map((v) => v.code).join(", "));
```

**Las fábricas de recorridos completos encadenarán estas funciones** con la verificación de la firma y la persistencia atómica, para que no se pueda saltar ni desordenar un control. Están en desarrollo; mientras tanto, estas funciones son la superficie estable.
