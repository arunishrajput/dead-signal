# ADR-0003: Scheduler + vanilla stores + typed event bus (no ECS)
- **Status:** Accepted
- **Date:** 2026-10-24 · **Phase:** planning

## Context
R3F encourages per-component `useFrame` callbacks. In a large game that scatters logic, makes update order implicit, and tempts per-frame React state updates (re-render storms). We need deterministic order (input → simulation → physics → camera → audio → streaming → render), throttled AI, budgets, and testable logic. Entity counts are modest (a handful of creatures, hundreds of interactables, thousands of instanced props handled by the GPU), so a full ECS isn't obviously needed.

## Decision
- One **Scheduler** with named phases and per-system `tickHz`, driven by a single R3F `useFrame` that also owns rendering (ARCHITECTURE §6).
- **Hot simulation state** lives in plain mutable objects owned by systems. **Meta/game state** lives in **zustand vanilla stores** (serializable, persisted via SaveSlices). The **UI** reads throttled snapshots.
- A **typed event bus** (`createEventBus<GameEvents>()`) decouples systems for discrete events (noise, pickups, flags, broadcasts). Read-only query APIs cover continuous data.

## Consequences
- ✅ Explicit, testable update order. Easy profiling per phase. No React in hot loops.
- ✅ Few concepts; easy for each new session to understand.
- ⚠️ Systems must be disciplined about ownership and disposal (enforced by conventions and review).
- If entity counts or cross-cutting queries grow painful (e.g. hundreds of AI agents), revisit with an ADR (candidate: `koota`).

## Alternatives considered
- **ECS (koota or miniplex):** powerful for many entities, but adds a paradigm and boilerplate we don't currently need.
- **Redux / RTK:** heavier than zustand and no benefit here.
- **Scattered `useFrame`:** rejected (implicit ordering, re-render risk).
