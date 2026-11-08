# ADR-0020: Interaction, items and overlays: one focus for everything you touch, an immutable inventory behind a service, overlays that pause the world, UI ports
- **Status:** Accepted
- **Date:** 2026-11-09 · **Phase:** P11
- **Refines:** ARCHITECTURE §7 (state), §11 (flow: overlays), §14 (interaction, items, inventory), §16 (the radio item, the master muffle); ADR-0018 (audio), ADR-0019 (doors)

## Context
Phase 11 makes the world touchable (BUILD_PLAN P11.1–P11.10): focus and prompts, items and the jhola, examine, documents, the radio as an item, the watch and map, placed protections, keys and locks. What shaped it:
- **Many owners, one hand.** Doors (P10), POI spots, pickups, papers, containers, a placed diya and a placement in progress all want `interact`; two rays (P10.4's door ray beside a new focus ray) would disagree about what you're looking at.
- **The UI lives outside the game's React tree** (ARCHITECTURE §7: the HUD reads stores created in `main.tsx`), but the jhola must *do* things (use, combine) and get an answer back.
- **Draw calls stay the tightest budget** (WebGL Low and High had 9 draws of margin in a storm after P10.8), and the dhaba is where most of P11's things lie.
- **Rapier removals in play are unsafe** (Known Issues): pickups can't get colliders that come and go.
- **Horror readability:** a highlight that lights a thing in the dark gives away what the torch should find.

## Decision
- **One interaction registry and one focus** (`game/interaction/`): every touchable thing is an `Interactable` by EntityId (kind, a mutable point, verb, hold, availability, its own mesh for the hint, `interact(eye)`). Focus is the centre ray first (a collider bound to an interactable: a door's leaf) and else the nearest point within 2.2 m and 15° with a clear line of sight. Press and hold go through one pure machine. A registry **override** lets a mode (placing a diya, a nail, salt) take focus and reuse the prompt and hold ring. P10.4's door ray is gone.
- **The hint multiplies the surface's own light** (custom blending: dst + dst × hint, fresnel-weighted), so a dark thing stays dark; the torch finds it, the hint never lights it. Warmed during loading (a degenerate triangle) so the first focus doesn't compile.
- **The inventory is pure and immutable** (`game/items/inventory.ts`), held in a zustand store and written only by an **inventory service** that applies its operations and emits the events (`item:picked`, `item:used`, `item:combined`, `inventory:full`). Behaviours another system owns (the radio, placing protections) are announced as `item:used`, not called.
- **UI ports:** `PlayStores` bundles what play publishes for the UI (the prompt, inventory, overlay, icons, examine, flags, radio, map, watch, world deltas) and `play.ports` holds the game services the UI may call while a game is mounted (`inventory`, `examine`), set on mount and cleared on unmount, read at call time. The UI gets direct answers (`UseOutcome`) without importing the game's objects through React.
- **Overlays over `playing`, not flow states:** the jhola, examine and the documents reader **pause the world** (the scheduler; audio keeps playing) and free the pointer without pausing the game; Bhola's map is held in real time with the pointer kept. Esc closes an overlay before it pauses. A gamepad reaches overlays as `nav` in the overlay store.
- **Coded item models merge to one draw** (vertex colour and per-vertex metalness/roughness under one node material), cast no shadows, and their materials are warmed with the POI (they hang in interiors, hidden during the warm-up). Pickups are points, never colliders.
- **Examine draws in the main canvas**, its own small scene after the post pipeline over a dimmed frame (depth cleared, colour kept), not a second renderer.
- **The radio item drives the existing AM chain** (P9.7) from the dial, the station's strength where the player stands and faces (an antenna lobe for direction-finding) and a proximity warning; a line sent through the radio from elsewhere comes in clear whatever the dial says. Covered ears are a master low-pass in the audio engine.
- **World deltas are recorded from events** (unlocked doors, taken pickups, emptied containers) into a store P12 will persist, and read when a POI builds.
- **Parallel workers on disjoint UI folders** (the jhola, the reader, the watch and map) with the shared contracts (stores, ports, stubs, per-feature string files) committed first by the orchestrator.

## Consequences
- ✅ Everything touchable shares one prompt, one hint and one hold ring; adding a new kind of thing is a registry entry.
- ✅ The UI stays a reader of stores plus a caller of two ports; the game never imports the UI.
- ✅ The phase stayed within PRD §6.1 on the perf route (storm: WebGL Low 114/120, High 293/300; paired p95 16.7–16.8 ms, 0 hitches).
- ⚠️ **Draw margins are down to 6 (WebGL Low) and 7 (WebGL High) in a storm** at the dhaba: count anything P12–P14 adds there; papers and pickups are one draw each.
- ⚠️ The world pausing under the jhola is a design choice to revisit with P14's Director (Alien-style real-time rummaging is the alternative).
- ⚠️ The first examine compiles its scene's pipelines (~57 ms once, under the paused overlay); pickups in POIs built during play compile their GLB materials on first sight.
- ⚠️ Local E2E with 4 workers on both renderers now pushes more cold WebGL loads past the 60 s budget (5 in the close's run, all green with 2 workers): consider a longer local load budget or 2 workers by default (P12).
