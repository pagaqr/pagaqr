# @pagaqr/checkout-react

Componente de React para el checkout del comprador. Muestra a quién le paga y cuánto, deja elegir entre un QR o un cobro enviado al celular, y sigue el estado del pago hasta que el servidor lo confirma.

- **Responsable (ver `docs/development/carriles.md`):** carril A.

- [Instalación](#instalación)
- [Uso](#uso)
- [Props](#props)
- [Qué espera del servidor](#qué-espera-del-servidor)
- [Cómo consulta el estado](#cómo-consulta-el-estado)
- [Seguridad](#seguridad)

## Instalación

Instala el tarball local de `@pagaqr/checkout-react` de la misma revisión
que el SDK. [Instalación desde el repositorio](../../README.md#a-mano).
La app aporta `react` y `react-dom` 19. El componente usa las rutas HTTP
que la tienda monta con el SDK.

## Uso

El componente es de cliente. Las props salen de la misma lectura del pedido en el servidor:

```tsx
import { PagaqrCheckout } from "@pagaqr/checkout-react";
import "@pagaqr/checkout-react/styles.css";

export function Checkout({ order }: { order: { id: string; version: number; totalCentavos: number } }) {
  return (
    <PagaqrCheckout
      orderId={order.id}
      orderVersion={order.version}
      totalCentavos={order.totalCentavos}
      merchantName="Café Origen S.A. de C.V."
    />
  );
}
```

Los estilos usan variables `--pagaqr-*` (colores, radio, tipografía) que la tienda puede sobrescribir para usar su propia paleta.

## Props

| Prop | Tipo | Qué es |
| --- | --- | --- |
| `orderId` | `string` | El pedido que se paga. |
| `orderVersion` | `number` | La versión que vio el comprador. Si el pedido cambió, el servidor rechaza el cobro. |
| `merchantName` | `string` | A quién le paga el comprador, leído en el servidor. |
| `merchantNotice` | `string` | Texto opcional debajo del nombre para aclarar quién recibe el pago. |
| `totalCentavos` | `number` | El total en centavos enteros, de la misma lectura que `orderVersion`. |
| `phonePrivacyNotice` | `CheckoutPhonePrivacyNotice` | Resumen, ruta local y versión del aviso. Configura `requireConsent` cuando el envío al celular exige confirmación separada. |
| `basePath` | `string` | Ruta local donde la tienda monta las rutas del pago. Por defecto, `/api/pagaqr`. |
| `pollIntervalMs` | `number` | Espera entre consultas mientras el pago sigue abierto. Por defecto, 3000 ms. |
| `onPaid` | `() => void` | Se llama una sola vez cuando el servidor confirma el pago. |
| `fetch` | `typeof fetch` | El `fetch` de todas las solicitudes. Sirve para pruebas y vistas de desarrollo. |

Con un nombre vacío, un total que no sea un entero positivo, una versión inválida o un `basePath` que no sea local, el componente no ofrece pagar y no hace ninguna solicitud.
Antes de usar el canal al celular, configura el aviso de la tienda.
[Privacidad del checkout](../../docs/compliance/privacidad-del-checkout.md).

## Qué espera del servidor

Usa tres rutas bajo `basePath`, las mismas que documenta el [README del SDK](../pagaqr/README.md#rutas-http):

| Solicitud | Para qué |
| --- | --- |
| `POST {basePath}/charge` | Crear el cobro por QR o al celular. |
| `GET {basePath}/orders/{orderId}/status` | Leer el estado del pago. |
| `GET {basePath}/orders/{orderId}/qr` | La imagen del QR. |

Cualquier respuesta que no sea exactamente una del contrato se trata como dudosa: el componente no muestra textos del servidor y, si un cobro pudo crearse, pide no pagar de nuevo mientras confirma.

## Cómo consulta el estado

- Una sola consulta a la vez; la siguiente se programa cuando termina la anterior.
- Cada consulta se corta a los 10 segundos.
- Tras un fallo espera 6, 12 y luego 15 segundos; con una respuesta buena vuelve al intervalo normal. Tras cinco fallos seguidos avisa una vez y sigue consultando.
- Se pausa con la pestaña oculta y consulta en cuanto vuelve a verse.
- Si se pierde la respuesta de un cobro, espera 15 segundos desde que lo mandó antes de volver a ofrecer los canales: el cobro pudo llegar al servidor y todavía no verse.
- Se detiene cuando el pedido queda pagado, cancelado o vencido. El vencimiento lo decide el servidor, nunca el reloj del navegador.

## Seguridad

- **Sin SDK en el navegador.** El paquete solo comparte tipos con `pagaqr`, y una prueba de tipos verifica que sigan coincidiendo.
- **CSP:** basta con `img-src 'self'` y `connect-src 'self'`. El componente no carga scripts, fuentes ni imágenes de otros dominios.
- **Sin almacenamiento:** no lee ni escribe `localStorage` ni `sessionStorage`; el canal y el estado vienen siempre del servidor.
