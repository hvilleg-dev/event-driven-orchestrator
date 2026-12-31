# Contribuir a event-driven-orchestrator

[English](CONTRIBUTING.md) · **Español**

Gracias por ayudar. Los pull requests pequeños y enfocados son los más fáciles de revisar.

## Preparación

```bash
git clone https://github.com/hvilleg-dev/event-driven-orchestrator.git
cd event-driven-orchestrator
npm install
npm test
npm run example
```

Necesitas Node.js 20 o superior.

## Cómo hacer cambios

1. Crea una rama: `git checkout -b feat/tiempos-limite`.
2. Agrega pruebas en `tests/` (usan `node:test`, incluido en Node).
3. Ejecuta `npm run typecheck` y `npm test`.
4. Si cambias una decisión de diseño, agrega o actualiza una entrada en [TRADE_OFFS.md](TRADE_OFFS.md).
5. Usa [Conventional Commits](https://www.conventionalcommits.org/es/): `feat(saga): agregar tiempos límite`.
6. Abre el pull request contra `master`. CI corre en Linux, Windows y macOS con Node.js 20, 22 y 24.

Por favor, mantén la librería sin dependencias de ejecución.
