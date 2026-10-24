# ADR-0011: Player controller on Rapier's KCC, with our own ground snap and contact filtering
- **Status:** Accepted
- **Date:** 2026-10-24 · **Phase:** P2 (P2.3, P2.5)
- **Refines:** ADR-0002 (which planned to use Rapier's own snap to ground)

## Context
ADR-0002 chose Rapier's `KinematicCharacterController` for the player: capsule, autostep, slope limits and snap to ground, all from Rapier. Building it in P2.3 against Rapier 0.19.2 (through @react-three/rapier 2.2.0), and testing camera smoothness in P2.5, turned up behaviour that the docs don't describe. Each case was reproduced headless against Rapier's source:
- **Any downward component in a grounded move** (even 0.1 mm, which is how Rapier's snap engages) makes the KCC pop 1–10 mm and lose up to 15% of a step's distance a few times a second on flat ground. The camera smoothness test caught it as visible stutter. At 1 cm it also defeats autostep on single ledges.
- **Clipping the velocity on every wall-like contact stalls the player on stairs.** A capsule climbs a step over several frames, riding the step's rounded edge, and that edge reports a wall normal.
- Rapier counts the character as grounded up to skin + 5 cm above a surface. The landing step often has no ground contact, and `computedGrounded()` is still true on the first step of a jump.
- Starting a capsule inside the skin, Rapier pushes it out at about 0.1 mm per step.

The GDD's movement (GDD §7.1) needs steady speed on flat ground, smooth 0.18 m stairs, a hard stop at 0.4 m steps and 50° ramps, and no slope jitter.

## Decision
- Keep Rapier's KCC for collision, sliding, autostep (0.35 m, min width 0.2 m) and slope limits (46°), with a 0.02 m skin. **Turn Rapier's snap to ground off.**
- **Grounded moves are purely horizontal.** After a grounded move that didn't go up, the controller casts the stance's capsule down (`groundGap()`, target distance = skin, up to `snapToGroundM`) and closes gaps over 2 mm. No hit means the player falls. A move that went up (autostep, slopes) stays grounded.
- **Only contacts above step height clip the velocity** (`witness1.y > feet + step + skin`). Lower contacts are step edges that autostep handles.
- Place the player at surface + skin (`placePlayer(…, liftM)`). Ignore `computedGrounded()` while rising. Take the landing surface from a short downward ray when the step has no ground contact.
- Lock this behaviour in with **headless tests on the real KCC** (`controller.rapier.test.ts`, `camera-rig.rapier.test.ts`) against the greybox colliders. To make that possible, `@dimforge/rapier3d-compat` is a devDependency at exactly the version @react-three/rapier pulls in (one copy in the lockfile).

## Consequences
- ✅ Constant eye speed on flat ground at 30/60/120/144 FPS. Stairs, ledges, ramps and the tunnel behave as the GDD says, on both renderers (E2E). The controller costs about 0.1 ms per frame.
- ✅ The quirks are written down (ARCHITECTURE §12) and guarded by tests that fail if a Rapier update changes them.
- ⚠️ One extra capsule cast per grounded step.
- ⚠️ We depend on undocumented KCC behaviour. **Bump `@dimforge/rapier3d-compat` only together with @react-three/rapier**, and rerun the headless suites. If they fail, recheck each quirk above before changing the workarounds.
- How we'd know it was wrong: stutter or popping on flat ground, stalls on stairs, or missed landings after a Rapier update.

## Alternatives considered
- **Rapier's snap to ground, tuned:** every probe size we tried (0.1 mm to 1 cm) caused the flat-ground hiccup, and the larger ones also broke autostep.
- **Our own controller from shape casts:** full control, but it reimplements sliding, autostep and slope handling that Rapier already does well.
- **A dynamic rigid body as the character:** floaty, fights friction on slopes, and is hard to tune for precise first-person movement.
