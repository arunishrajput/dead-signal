---
id: P11-T8-watch-map
task: P11.8
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-afc3cee3f42dc6526"
created: 2026-11-08
---

# Brief: the wristwatch and Bhola's hand-drawn map

## Goal
Two diegetic instruments (GDD §11: "no minimap, no quest markers"). **The watch:** raising the
wrist with T shows an old analogue wristwatch in the lower right with the game's time (the hands
stop at the 23:55 broadcast hold, which the player should feel: the second hand frozen, a subtle
cue). **The map:** M brings up Bhola's hand-drawn map of Kalaghat, held in real time (the world
keeps going; you can still look and walk): ink on worn paper, the valley's roads, the river, the
places he marked, with the player's own pencil annotations appearing on places as they are
discovered. There's **no player arrow** except when standing near a known landmark (then a small
pencilled mark and facing tick at the player's spot). It should feel made by hand in 1986, not
like a GPS.

## Read first
- `CLAUDE.md` (architecture rules, DoD, layers: `ui` may import `game`, `content`, and `engine`
  as types only), `docs/CONVENTIONS.md` §2–§4, §7–§8
- `docs/GDD.md` §2 (setting), §6 (world design: the places), §11 (UI/UX), §14 (cultural care)
- `docs/ARCHITECTURE.md` §7 (state), §11 (the Overlays paragraph: the map is held in real time,
  the pointer kept; M toggles it, never over another overlay)
- `src/game/stores/map.store.ts` (`MapView`: discovered POI ids, `here`, `player` only near a
  landmark; `WatchView`: raised, minuteOfDay, held), `src/game/world/map-watch.system.ts`,
  `src/game/world/discovery.ts`, `src/content/tuning/map.ts`
- `src/content/world/layout.ts` (`KALAGHAT`: `pois` with ids, names, positions, pads; `roads`;
  `river`; `halfExtentM`/`playableHalfExtentM`) and `src/content/schemas/world.schema.ts`
- `src/ui/hud/RadioDial.tsx` + CSS and `src/ui/hud/InteractionPrompt.tsx` (HUD patterns: an SVG
  instrument, `aria-label`, CSS modules, `prefers-reduced-motion`), `src/app/App.tsx` (where the
  stubs are mounted: `<Watch>` while playing and no overlay; `<BholaMap>` while playing)
- `tests/e2e/fixtures.ts`, `tests/e2e/radio.spec.ts` (E2E patterns)

## Files owned (ONLY these may be created or modified)
- `src/ui/hud/Watch.tsx` (stub exists; keep its export and props), `src/ui/hud/Watch.module.css`
- `src/ui/map/**` (`BholaMap.tsx` stub exists; keep its export and props)
- `src/content/strings/en-map.ts` (spread into `en.map`; every visible string, the place
  annotations' wording too; Devanagari where Bhola would write it, e.g. "ढाबा", next to the
  English names already in the layout)
- `tests/e2e/watch-map.spec.ts` (new), unit tests next to new pure modules in `src/ui/map/`
  (e.g. a projection from world x/z to the sheet)
- `.claude/briefs/P11-T8-watch-map.md` (tick steps, Resume Log)

Do **not** edit `App.tsx`, `GameRoot.tsx`, the stores, the systems, `en.ts`, the layout,
PROGRESS.md or any dependency. If one of those needs a change, stop and write it under Blockers.

## Interfaces / contracts to honor
```ts
export function Watch(props: { watch: WatchStore }): ReactElement | null;   // shows while raised
export function BholaMap(props: { play: PlayStores }): ReactElement | null;  // shows while
//   play.overlay.getState().open?.id === 'map'; reads play.map (MapView) and KALAGHAT (content).
// `__DS__.map.discoverAll()` marks every place found (tests); `__DS__.state().map`, `.watch`.
// The watch: `__DS__.input.press('watch')` toggles it (the `ui.watch` system); M: `press('map')`.
```
- The map is DOM/SVG (not the 3D canvas): a sheet over the centre of the screen, slightly tilted
  as if held, paper texture from CSS gradients or SVG filters (feTurbulence is fine), ink lines
  with a little wobble (pre-computed jitter, deterministic per segment, not per frame), the river
  and roads from the layout, Bhola's own labels for a handful of places he'd know (the dhaba,
  bazaar, mandir, bridge, relay mast) in ink, the rest appearing in pencil as discovered.
  No compass rose of a modern kind; a hand-drawn N arrow is fine. Readable at 1280×800 and at
  phone-width 375 px wide windows (it scales). `pointer-events: none` (the game keeps the
  pointer) except nothing: it's purely visual, with an `aria-label` summary (places found, where
  you are if known).
- The watch: an SVG face (hour and minute hands, a seconds hand that sweeps with game seconds or
  stays still at a hold), a worn steel case on a leather strap, lower right, `aria-label` with the
  time ("Watch: 23:55"). It animates only on store changes (the minute) plus a CSS rotation for
  the seconds hand that pauses while `held`; respect `prefers-reduced-motion`.
- Strings by key from `en.map`; no inline text.

## Steps
- [x] s1. The watch: face, hands from `minuteOfDay`, the hold cue; screenshot it raised at 22:00
  and at 23:55 (`?time=23:54`: the clock holds at 23:55).
- [x] s2. The map's projection (pure, unit-tested: world x/z ↔ sheet coordinates, the valley
  framed with a margin) and its drawing: paper, river, roads, Bhola's labels.
- [x] s3. Discovered places in pencil (from `play.map.discovered`), the player's mark only when
  `here` is set (with a facing tick from `player.yawDeg`); the `aria-label` summary.
- [x] s4. `tests/e2e/watch-map.spec.ts` (state + DOM, CI-capable): `level=world&spawn=dhaba`;
  press `watch` → the watch shows with the game time in its label; press it again → hidden;
  press `map` → the map shows; the dhaba (spawn, within reach) is discovered and the player mark
  shows; teleport 200 m off any place → no player mark; `__DS__.map.discoverAll()` → every place
  labelled; press `map` → hidden.
- [x] s5. Runtime check: screenshots of the map (fresh, and after `discoverAll`) and the watch on
  `?renderer=webgpu` and `?renderer=webgl`; no console errors. Paths in the Resume Log.

## Acceptance criteria
- [x] T raises and lowers a readable analogue watch with the game time; it stops at the hold
- [x] M shows Bhola's map over a live world; places discovered appear in pencil; the player is
  placed only near a known landmark
- [x] Accessible labels on both; reduced motion respected
- [x] E2E `watch-map.spec.ts` passes on webgl and webgpu locally (`--workers=1` if the GPU is busy)
- [x] `pnpm check` passes (the whole thing)
- [x] No console errors at runtime

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/watch-map.spec.ts --workers=1
```

## Out of scope
- The map's story annotations (P15+), fog of war shading, zooming or panning the map, a 3D watch
  model, saving discoveries (P12).
- Any change outside Files owned; new npm dependencies; new assets.

## Blockers
_(none)_

## Resume Log
- 2026-11-08 created by orchestrator
- 2026-11-08T21:45 s1 done: Watch.tsx/.module.css (SVG steel case, leather strap, 12/3/6/9 dial, hour+minute hands stepped from a running minute count so midnight turns forward, seconds hand a CSS sweep of one game minute keyed on the minute; hold: stands at 12 with a catch-twitch, the crystal mists; reduced motion: no raise/sweep/twitch), pure `ui/map/watch-face.ts` (+7 tests), `en.map.watch`; verified: pnpm check → 139 files/1151 tests pass, layers + lint clean; screenshots p118-watch-2200-webgpu.png, p118-watch-2355-webgpu.png (aria 'Watch: 23:55. The second hand has stopped.', held true, 0 console errors)
- 2026-11-09T09:10 s2 done: pure `projection.ts` (fit POIs+roads +90 m into a 1000² sheet, margin 56; **east on the left**: the world seen from above is the GDD map mirrored, ARCHITECTURE §10, so the sheet matches what the player sees; `facingOnSheetDeg` = 180° − yaw), `ink.ts` (FNV seed, value-noise tremor, `inkPath` wobble pinned at the ends, `pencilRing`), `sheet-art.ts` (river, roads by kind, ridge humps, rim peaks, pines/oaks scatter clear of places/labels/roads/river, the mandir's grove crescent, bridge span angle), `sheet-labels.ts` (label lines + rough boxes), `places.ts` (glyph + label spot per POI); `SheetBase`/`SheetWear`/`PlaceGlyph`/`SheetPlaces` + `BholaMap.module.css` (feTurbulence mottle and grain, folds, chai ring, Kalam via its own @font-face 'DS Hand' on the shipped woff2s, blue-ballpoint ink, paper halos under lettering); `en.map.sheet` + `en.map.places` (Devanagari for Bhola's five). SheetPlaces already draws the pencil (s3's half); verified: pnpm check → 143 files/1182 tests pass, layers + lint clean; screenshots p118-map-fresh-webgpu.png, p118-map-all-webgpu.png, 0 console errors
- 2026-11-09T09:35 s3 done: pencil for found places (ring + dot + name; under Bhola's ink the English gloss), the player's mark only while `here` and `player` are set (pencil ring, dot, facing tick rotated `facingOnSheetDeg(yawDeg)`, `data-testid=map-player`), `mapSummary` aria-label ("…N of 15 places found. You are by Bhola's dhaba." / "You can't tell where you are on it."), tunnel note kept clear of the scatter; verified: pnpm check → 143 files/1184 tests pass; runtime at the dhaba spawn: here poi:dhaba, mark shown, tick toward the town; teleported to (−700, h, −560): here null, no mark, summary "can't tell"; 0 console errors
- 2026-11-09T10:05 s4 done: `tests/e2e/watch-map.spec.ts` (dhaba spawn; clock stopped at 22:00 → `Watch: 22:00`; 23:54 at 600× → held, label `Watch: 23:55. …stopped`, `data-held=true`; T lowers; M opens (overlay `map`), dhaba found + pencil + `map-player`, 5 inked labels; teleport to (−700, h, −560) → `here` null, no mark, "can't tell"; `discoverAll` → every place found and pencilled, "15 of 15"; M closes; no console errors). Note: `state().overlay.open` is the id string. Run on a private port (gitignored `.vite/p118-pw.config.ts`, port 4188) so no other worktree's preview on 4173 is reused; verified: `playwright test watch-map.spec.ts --workers=1` → webgl ✓ (45.5 s), webgpu ✓ (6.9 s); `CI=1 … --project=webgl` (SwiftShader) ✓ 46.2 s; pnpm check → 143 files/1184 tests pass
- 2026-11-09T10:40 s5 done: runtime screenshots (dir /private/tmp/claude-501/-Users-arunishrajput-Developer-02Projects-Dead-Signal/24947097-2f6d-49f3-ab66-f840043ef704/scratchpad/): p118-final-watch-{webgl,webgpu}.png (22:00), p118-final-watch-hold-webgpu.png + p118-final-watch-375-hold-webgl.png (23:55, "second hand has stopped"), p118-final-map-fresh-{webgl,webgpu}.png, p118-final-map-all-{webgl,webgpu}.png, p118-final-map-375-webgl.png (phone width: the sheet scales to 345 px; town lettering ≈ 8–9 CSS px there), p118-final-watch-375-reduced-webgl.png (reduced motion: raise and sweep animations `none`). 0 console errors on every run. Fix found here: the watch's case was clipped at phone width, so its bottom offset now scales with its width (`calc(var(--watch-w) * -0.19)`). Final: E2E webgl ✓ 49.2 s, webgpu ✓ 7.6 s; pnpm check → 143 files/1184 tests pass, lint + layers clean.
- For the orchestrator: (1) **The sheet is mirrored relative to GDD §6.1's ASCII map, deliberately**: east on the left, north up, because the world as seen is the GDD map mirrored (ARCHITECTURE §10). The dhaba is at the bottom right and the haveli/river on the left; the facing tick matches in-game turns. Worth a line in ARCHITECTURE §11 or GDD §11 (outside my files). (2) The map uses Kalam through its own `@font-face` ('DS Hand') on `/assets/fonts/kalam-bold-01/*.woff2`, so it doesn't depend on the asset loader. (3) In a worktree with symlinked node_modules, `pnpm <script>` fails its deps check (`ERR_PNPM_UNSAFE_MODULES_DIR`); use `pnpm_config_verify_deps_before_run=false`. The dev server also needs `server.fs.allow` for the real node_modules plus its own `cacheDir` (otherwise it rewrites the shared `node_modules/.vite`). My gitignored wrappers are in `.vite/` (p118-vite.config.mjs, p118-pw.config.ts, p118-shot.mjs). (4) The Watch is unmounted under any overlay (App), so it can't show over the map; that's App's rule, unchanged.
