# TrajectoryStudio

Interactive 3D orbital mechanics and trajectory visualization teaching workbench.

> **Educational Simulation Only:** TrajectoryStudio is designed for learning and visual intuition—not for operational spacecraft navigation, flight dynamics, or collision avoidance.

See **[USER_GUIDE.md](./USER_GUIDE.md)** for full instructions, controls, keyboard shortcuts, and guided experiments.

## Quick Start

```bash
npm install
npm run dev
```

To access from another machine on your local network:

```bash
npm run dev -- --host
```

## Verification & Testing

```bash
# TypeScript strict typecheck
npm run typecheck

# Headless Physics V&V Benchmarks (Curtis / Analytical) & State Tests
npm test

# Production static bundle build
npm run build

# Browser WebGL2 End-to-End Tests (Playwright + Chromium)
npm run test:e2e
```
