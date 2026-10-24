# ADR-0002: Rapier physics via @react-three/rapier with manual stepping
- **Status:** Accepted (snap to ground refined by [ADR-0011](0011-player-kcc-own-ground-snap.md): our controller snaps, not Rapier)
- **Date:** 2026-10-24 · **Phase:** planning

## Context
We need a robust first-person character controller (slopes, steps, crouch), static world collision for a streamed 2×2 km world (heightfields per chunk, building colliders), kinematic doors, and fast raycasts for interaction, AI line of sight and audio occlusion. Physics must be deterministic enough for consistent movement across frame rates.

## Decision
- **Rapier** (WASM, `@dimforge/rapier3d-compat`) through **@react-three/rapier** for declarative colliders that mount and unmount with streamed chunks and POIs.
- Use Rapier's **KinematicCharacterController** for the player (capsule, autostep, slope limits, snap to ground).
- **Manual fixed stepping (60 Hz)** from our Scheduler's `fixed` phase (`<Physics paused>` + explicit `step`), with interpolation for rendering. The exact API is verified in P2.
- Colliders only for the inner streaming rings. Shared, budgeted raycast queries (`engine/physics/queries.ts`).

## Consequences
- ✅ A mature, fast, well-maintained engine with a first-class character controller.
- ✅ Declarative collider lifecycle fits chunk streaming.
- ⚠️ The WASM init is async and must be awaited at boot (it's in the loading flow).
- ⚠️ We bypass @react-three/rapier's own loop. If its API makes manual stepping awkward, we use the raw `world` from `useRapier()`.

## Alternatives considered
- **cannon-es:** simpler but slower, and no good built-in character controller.
- **Jolt (WASM):** excellent but heavier integration work and no R3F bindings of comparable maturity.
- **Custom kinematic controller + BVH (three-mesh-bvh):** possible, but reimplements what Rapier provides, and the BVH's WebGPU compatibility is unproven.
