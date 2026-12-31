# Contributing to event-driven-orchestrator

**English** · [Español](CONTRIBUTING.es.md)

Thanks for helping. Small, focused pull requests are easiest to review.

## Setup

```bash
git clone https://github.com/hvilleg-dev/event-driven-orchestrator.git
cd event-driven-orchestrator
npm install
npm test
npm run example
```

You need Node.js 20 or newer.

## Making changes

1. Create a branch: `git checkout -b feat/saga-timeouts`.
2. Add tests in `tests/` (they use Node's built-in `node:test`).
3. Run `npm run typecheck` and `npm test`.
4. If you change a design decision, add or update an entry in [TRADE_OFFS.md](TRADE_OFFS.md).
5. Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(saga): add step timeouts`.
6. Open a pull request against `master`. CI runs on Linux, Windows and macOS with Node.js 20, 22 and 24.

Please keep the library free of runtime dependencies.
