# ADR-0021: Game sessions, saves and the menus: a session per scene mount, slices applied before anything reads them, quarantine instead of deletion, the radio dial as the menu
- **Status:** Accepted
- **Date:** 2026-11-09 · **Phase:** P12
- **Refines:** ARCHITECTURE §7 (settings persistence), §11 (flow, sessions, death, pause, menus), §12 (physics teardown), §17 (save system); ADR-0002 (state), ADR-0020 (play stores, overlays)

## Context
Phase 12 turns the game into a game you can leave and come back to (BUILD_PLAN P12.1–P12.8): the final flow, saves in IndexedDB with migrations, save points and autosave, the title, settings, pause, death and reload.
- **State lives in two places:** objects GameRoot creates per mount (the clock, the weather, the player's pose, the torch, the radio) and stores the app creates once and hands down (inventory, world deltas, flags, map: ADR-0020's play stores), which outlive any game scene.
- **The world builds itself as it streams:** the player spawns where the pose says at the R3F tree's mount, streaming starts around it, POIs read the world deltas when they build. A save must be in place before any of that runs.
- **PRD §6.4:** saves never corrupt silently, are quarantined rather than deleted, and migrate; settings persist apart from saves.
- **Settings were in localStorage** (P1.5), read synchronously at boot; saves need IndexedDB (size, structured data, thumbnails).
- **The menus are the radio** (GDD §11): the title is a radio on a rainy windowsill, the pause fills the screen with static and its menu is the dial; the entry chunk must stay small (PRD §6.2: the game chunk loads on New Game).

## Decision
- **A session per game-scene mount.** `flow.session = { id, source }` (`new` or a save slot) starts with every `newGame`, `loadGame` and `retry`; the shell keys `GameRoot` by the session id. Loading a save or retrying after death mounts a fresh scene from its source, rather than resetting a live one in place. `lastSave` (written or loaded this session) is what `retry` comes back to.
- **Slices are applied in GameRoot's layout effect.** That is after render (writing the app's stores during render would update other components mid-render), and before anything reads the state (the R3F tree mounts after the commit; systems register in effects). A new session first puts the play stores back to a new game's (`resetPlayStores`). The shell reads the slot's file before mounting the scene; an empty or damaged slot, or a failing required slice, goes back to the title with a notice (`loadFailed`).
- **The save manager is game-agnostic** (`engine/save/`). Slices register with `required` and `order`. A save is written only when every slice's snapshot passes its own schema. On load every slice is migrated (`migrations[v]`, v → v + 1) and validated before any is applied. A damaged envelope or a failing required slice **moves** the file to `ds:quarantine:<ms>-<slot>`; a failing optional slice keeps its fresh state and a **copy** is quarantined. Nothing is ever deleted.
- **The torch's and the radio's state move to GameRoot** so the player and radio slices can own them; the player spawns from the pose (the level's spawn or the save's).
- **Settings are a versioned slice under their own IndexedDB key** (`ds:settings`, v2). The v1 localStorage file is migrated once and left in place; `main.tsx` awaits the load before rendering. Writes are coalesced (one in flight, then the latest state).
- **Save points are world content.** Three Deep Sthaan shrines are layout POIs with a prefab (placed on road verges by scanning the compiled roads, guarded by a test). Lighting the diya is a world delta (`lit`: world slice v2, migrated from v1) that switches the POI's lamp on. The shrine opens an overlay that pauses the world (ADR-0020's pattern). The thumbnail is captured by a one-shot render system after the post pass, so the canvas is read in the task that drew it.
- **Teardown checks Rapier liveness.** `@react-three/rapier` frees its world in `<Physics>`'s cleanup, which React runs before its children's, so pools and bodies check `isLive()` before touching a collider or body as the scene goes away. The check reads Rapier's private `colliderSet.raw` and never asks the world, whose proxy would build a fresh one.
- **The menus are DOM.** The title (SVG/CSS and one rain canvas), the dial menu (`ui/menu/DialMenu`: real buttons, the pause reuses it), the slot list (load and save modes, reused by the shrine), the settings "job card", and the pause's static. All of it ships in the entry chunk without three.js (+18 KB gzip for the title).
- **Esc has one owner per view:** the pause controls own Esc-to-resume (with their guard against the lock-release Esc), and menus and sub-views catch Esc in the window's capture phase.
- **Parallel worktree workers** built the title and the settings menu on disjoint files, after the orchestrator committed the shared contracts (flow actions, screen slots and stubs, settings fields, per-screen string files).

## Consequences
- ✅ Saving, loading, death and retry go through one path (a new session from a source), so a loaded game is built exactly like a new one.
- ✅ Old saves keep loading (slice migrations; v1 world deltas and v1 settings already migrate), and a broken save is set aside where it can be inspected.
- ✅ The first in-page unmount of the scene found a latent crash (collider pools parking on a freed world), now covered by a unit test.
- ⚠️ **A retry rebuilds the whole scene, renderer and shader programs included**, so it costs about a first load (WebGL locally ~25 s, outliers to 60 s; WebGPU much less). Keeping the renderer and Canvas across sessions and remounting only the scene inside is the follow-up (P18).
- ⚠️ Not saved yet: doors' open/closed state (they load closed; locks are deltas), placed protections (P14, when wards matter), stance and pitch. P15's narrative extends the stub slice by a version bump.
- ⚠️ The settings menu applies the renderer choice only on the next start (the renderer is created at boot).
- ⚠️ The Playwright MCP browser is shared between agents; parallel workers verify with private headless scripts and scratch configs on their own ports.
