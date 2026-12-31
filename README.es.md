# event-driven-orchestrator

[English](README.md) · **Español**

> Sagas para Node.js y TypeScript: ejecuta los pasos de un proceso en orden y, cuando uno falla, deshace los pasos que ya terminaron, en orden inverso. Incluye un pequeño bus de eventos que registra cada paso. Sin dependencias de ejecución.

[![CI](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/codeql.yml/badge.svg)](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/codeql.yml)
[![Licencia: MIT](https://img.shields.io/badge/Licencia-MIT-blue.svg)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/node-%3E%3D20-blue.svg)
![Dependencias: 0](https://img.shields.io/badge/dependencias-0-brightgreen.svg)

<p align="center">
  <img src="docs/assets/example-output.svg" alt="Ejemplo de saga de un pedido: el pago y el inventario terminan, el envío falla y luego se deshacen el inventario y el pago" width="820">
</p>

<sub>Salida real de <code>npm run example</code>: el paso de envío falla, así que se liberan los productos reservados y se devuelve el pago.</sub>

## Qué hace

Una compra cobra la tarjeta, reserva el stock y agenda un envío. Si el envío no se puede agendar, hay que devolver el stock y reembolsar la tarjeta, en ese orden. Escribir esa limpieza a mano en cada proceso es donde se esconden los errores. Con esta librería describes los pasos y cómo deshacer cada uno una sola vez:

```mermaid
graph LR
    A[process-payment] --> B[reserve-items] --> C[schedule-shipment]
    C -. falla .-> D[unreserve] -.-> E[refund]
    style C fill:#F44336,color:#fff
    style D fill:#FFB300
    style E fill:#FFB300
```

- **Pasos en orden:** cada paso recibe los datos de la saga y los resultados de los pasos anteriores.
- **Deshacer automático:** cuando un paso falla, las compensaciones de los pasos terminados corren en orden inverso.
- **Todo es un evento:** `saga.started`, `saga.step.completed`, `saga.step.failed`, `saga.compensation.executed`, `saga.failed`… Suscríbete para registrar, alertar o armar paneles. Los eventos de una ejecución comparten un `correlationId`.
- **Fallos claros:** si falta un handler, el paso falla; si una compensación falla, queda registrada y las demás igual corren.
- **Pequeña:** un archivo, con tipos, sin dependencias de ejecución.

Corre en un solo proceso y guarda todo en memoria. Es una base clara para aprender el patrón saga o para servicios pequeños, no un reemplazo de un motor de flujos persistente (mira [TRADE_OFFS.md](TRADE_OFFS.md)).

## Inicio rápido

```bash
git clone https://github.com/hvilleg-dev/event-driven-orchestrator.git
cd event-driven-orchestrator
npm install
npm run example           # el envío falla y todo se deshace
npm run example -- --ok   # todos los pasos salen bien
```

Para usarla en tu proyecto, instálala desde GitHub (todavía no está en npm):

```bash
npm install github:hvilleg-dev/event-driven-orchestrator
```

## Uso

```ts
import { EventDrivenOrchestrator } from 'event-driven-orchestrator';

const orchestrator = new EventDrivenOrchestrator();

orchestrator
  .registerAction('process-payment', async (ctx) => payments.charge(ctx.data.orderId))
  .registerAction('refund', async (ctx) => payments.refund(ctx.data.orderId))
  .registerAction('reserve-items', async (ctx) => stock.reserve(ctx.data.orderId))
  .registerAction('unreserve', async (ctx) => stock.release(ctx.data.orderId))
  .registerAction('schedule-shipment', async (ctx) => shipping.book(ctx.data.orderId));

orchestrator.subscribe('saga.failed', (event) => alert(event.payload.error));

const saga = orchestrator.createSaga(
  [
    { id: 'payment', action: 'process-payment', compensation: 'refund' },
    { id: 'inventory', action: 'reserve-items', compensation: 'unreserve' },
    { id: 'shipping', action: 'schedule-shipment' },
  ],
  { orderId: 'A-1042' }
);

const result = await orchestrator.executeSaga(saga.id);
// result.status: 'completed' o 'failed'
// result.compensatedSteps: ['inventory', 'payment'] si falló el envío
```

## API

| Método | Qué hace |
|---|---|
| `registerAction(nombre, handler)` | Registra el código de una acción o compensación. El handler recibe `{ sagaId, stepId, action, data, results }`. |
| `createSaga(pasos, datos?)` | Crea una saga. Cada paso necesita `id` y `action`, y puede tener `compensation`. |
| `executeSaga(id)` | La ejecuta una vez. Devuelve la saga: `status`, `completedSteps`, `compensatedSteps`, `results`, `error`, `compensationErrors`. |
| `publishEvent(tipo, datos, origen)` | Registra un evento y llama a sus suscriptores. |
| `subscribe(tipo, handler)` | Escucha un tipo de evento, o `*` para todos. Devuelve una función para dejar de escuchar. |
| `getEventLog()` / `getSagaEvents(id)` | Todos los eventos, o solo los de una saga. |
| `getSaga(id)` | El estado actual de la saga. |

Si un suscriptor lanza un error, el publicador no se detiene: el error queda como un evento `orchestrator.handler.failed`.

## Desarrollo

```bash
npm test            # compila y corre las pruebas (node:test)
npm run typecheck   # revisión estricta de TypeScript
npm run build       # salida en dist/
```

CI corre en Linux, Windows y macOS con Node.js 20, 22 y 24. Las notas de diseño están en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) y [TRADE_OFFS.md](TRADE_OFFS.md).

## Contribuir

Mira [CONTRIBUTING.es.md](CONTRIBUTING.es.md), el [código de conducta](CODE_OF_CONDUCT.es.md) y la [política de seguridad](SECURITY.es.md).

## Licencia

[MIT](LICENSE) © Harold Villegas
