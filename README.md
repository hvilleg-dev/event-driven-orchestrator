# event-driven-orchestrator

**English** · [Español](README.es.md)

> Sagas for Node.js and TypeScript: run the steps of a business process in order, and when one fails, undo the steps that already finished, in reverse order. Comes with a small in-process event bus that records every step. No runtime dependencies.

[![CI](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/codeql.yml/badge.svg)](https://github.com/hvilleg-dev/event-driven-orchestrator/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/node-%3E%3D20-blue.svg)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

<p align="center">
  <img src="docs/assets/example-output.svg" alt="Order saga example: payment and inventory complete, shipping fails, then inventory and payment are compensated" width="820">
</p>

<sub>Real output of <code>npm run example</code>: the shipping step fails, so the reserved items are released and the payment is refunded.</sub>

## What it does

A checkout charges a card, reserves stock and books a shipment. If the shipment can't be booked, you have to give the stock back and refund the card, in that order. Writing that clean-up by hand for every process is where bugs hide. This library lets you describe the steps and their undo actions once:

```mermaid
graph LR
    A[process-payment] --> B[reserve-items] --> C[schedule-shipment]
    C -. fails .-> D[unreserve] -.-> E[refund]
    style C fill:#F44336,color:#fff
    style D fill:#FFB300
    style E fill:#FFB300
```

- **Steps in order:** each step gets the saga's input and the results of the steps before it.
- **Automatic undo:** when a step throws, the compensations of the finished steps run in reverse order.
- **Every move is an event:** `saga.started`, `saga.step.completed`, `saga.step.failed`, `saga.compensation.executed`, `saga.failed`… Subscribe to log, alert or build dashboards. Events of one run share a `correlationId`.
- **Honest failures:** a missing handler fails the step, a compensation that throws is recorded, and the others still run.
- **Tiny:** one file, typed, no runtime dependencies.

It runs in one process and keeps everything in memory. It's a clear base for learning the saga pattern or for small services, not a replacement for a durable workflow engine (see [TRADE_OFFS.md](TRADE_OFFS.md)).

## Quick start

```bash
git clone https://github.com/hvilleg-dev/event-driven-orchestrator.git
cd event-driven-orchestrator
npm install
npm run example        # shipping fails, everything is undone
npm run example -- --ok   # every step succeeds
```

To use it in your project, install it from GitHub (it is not on npm yet):

```bash
npm install github:hvilleg-dev/event-driven-orchestrator
```

## Usage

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
// result.status: 'completed' or 'failed'
// result.compensatedSteps: ['inventory', 'payment'] when shipping failed
```

## API

| Method | What it does |
|---|---|
| `registerAction(name, handler)` | Registers the code for an action or compensation name. The handler gets `{ sagaId, stepId, action, data, results }`. |
| `createSaga(steps, data?)` | Creates a saga. Steps need an `id` and an `action`, and may have a `compensation`. |
| `executeSaga(id)` | Runs it once. Resolves with the saga: `status`, `completedSteps`, `compensatedSteps`, `results`, `error`, `compensationErrors`. |
| `publishEvent(type, payload, source)` | Records an event and calls its subscribers. |
| `subscribe(type, handler)` | Listens to one event type, or `*` for all. Returns a function that stops listening. |
| `getEventLog()` / `getSagaEvents(id)` | Every event, or only one saga's events. |
| `getSaga(id)` | The saga's current state. |

A subscriber that throws doesn't stop the publisher: the error is recorded as an `orchestrator.handler.failed` event.

## Development

```bash
npm test            # compile and run the tests (node:test)
npm run typecheck   # strict TypeScript check
npm run build       # output in dist/
```

CI runs on Linux, Windows and macOS with Node.js 20, 22 and 24. Design notes are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [TRADE_OFFS.md](TRADE_OFFS.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

## License

[MIT](LICENSE) © Harold Villegas
