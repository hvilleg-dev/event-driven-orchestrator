# Changelog

## [3.0.0] - 2026-12-31

### Fixed

- Saga steps now run real code: register it with `registerAction(name, handler)`. Before, steps only waited 100 ms and always succeeded.
- When a step fails, the compensations of the finished steps run in reverse order. Before, compensation could never happen.
- CI now runs on the `master` branch (it listened on `main`, so it never ran), with a lockfile, on Linux, Windows and macOS with Node.js 20, 22 and 24.

### Changed

- A step whose action has no registered handler fails, and the saga is compensated.
- New saga fields: `compensatedSteps`, `results`, `data`, `error`, `compensationErrors`. New events: `saga.started`, `saga.step.failed`, `saga.completed`, `saga.failed`, `saga.compensation.failed`, `saga.compensation.skipped`.
- `subscribe` returns a function that stops listening, and accepts `*` for every event.
- Events of a saga run carry a `correlationId`; `getSagaEvents(id)` returns them.
- No runtime dependencies (`uuid` replaced by `crypto.randomUUID`). Tests use `node:test`. Requires Node.js 20 or newer.
- Removed Jest, ESLint and TypeDoc from the dev tools.

### Added

- `examples/order-saga.ts` (`npm run example`).
- README in English and Spanish, security policy, code of conduct.

## [2.0.0] - 2026-11-04

### Added

- Event-driven orchestrator core implementation
- Saga pattern with compensation support
- Event sourcing and audit logging
- Distributed transaction coordination
- Production-grade architecture documentation
- 5+ comprehensive ADRs (Architecture Decision Records)
- Full TypeScript strict mode implementation
- Jest tests with 80%+ coverage
- GitHub Actions CI/CD pipeline
- CodeQL security scanning
- MIT License

### Architecture Patterns Demonstrated

- Event-Driven Architecture
- Saga Pattern (Orchestration)
- Event Sourcing
- Circuit Breaking
- Compensation-based Transactions
- Distributed Tracing Ready

[2.0.0]: https://github.com/hvilleg-dev/event-driven-orchestrator/releases/tag/v2.0.0
