---
id: P11-T4-jhola
task: P11.4
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-aadbec83aca13f742"
created: 2026-11-08
---

# Brief: the jhola, the inventory overlay, with 3D item renders

## Goal
The player's cloth shoulder bag (GDD §7.10, §11) as an overlay: a cloth laid across the lower
screen with the 8 slots, the pouch (keys, story items), the torch and radio shown "in hand",
counts and charges, the selected item's name (English, with its Devanagari name under it) and
description, and its actions: **Use**, **Combine** (pick a second item), **Examine** (opens the
examine overlay, P11.5 draws it) and **Letters** (opens the documents reader's folder, P11.6).
Each item is drawn as a small 3D render of its model (render-to-texture once per item). Mouse,
keyboard and gamepad all work; everything has accessible labels. It's the player's hands in the
dark: it should feel tactile and worn, not like a web form.

## Read first
- `CLAUDE.md` (architecture rules, DoD), `docs/CONVENTIONS.md` §2–§5, §7–§8
- `docs/GDD.md` §7.10 (Inventory), §11 (UI/UX: diegetic first), §14 (cultural care)
- `docs/ARCHITECTURE.md` §7 (state), §11 (the Overlays paragraph, P11.3b), §14 (Items, Inventory)
- `src/game/stores/play-stores.ts` (`PlayStores`, `PlayPorts`), `src/game/stores/overlay.ts`,
  `overlay.store.ts` (open/close, `nav`), `src/game/stores/inventory.store.ts`,
  `src/game/stores/item-icons.store.ts`
- `src/game/items/inventory.ts` (`Inventory`, `Stack`), `inventory-service.ts` (`InventoryService`,
  `UseOutcome`), `item-models.ts` (`createItemModel`), `src/content/items/items.ts`,
  `src/content/schemas/item.schema.ts`, `src/content/strings/en.ts` (`en.items`)
- `src/ui/hud/InteractionPrompt.tsx` + `.module.css`, `src/ui/subtitles/Subtitles.tsx` (UI
  patterns: stores via `useStore`, strings by key, CSS modules)
- `src/engine/render/Warmup.tsx`, `src/game/GameRoot.tsx` (where `<ItemIcons>` is mounted: inside
  the Canvas and `AssetProvider`), `src/game/assets/useAsset.ts` (`useAssets`)
- `tests/e2e/fixtures.ts`, `tests/e2e/interaction.spec.ts` (E2E patterns)

## Files owned (ONLY these may be created or modified)
- `src/ui/jhola/**` (the stub `Jhola.tsx` exists and is mounted by `App` while playing; keep
  its export name and props)
- `src/content/strings/en-jhola.ts` (spread into `en.jhola`; add every jhola string here)
- `src/game/items/ItemIcons.tsx` (stub exists, mounted in GameRoot; keep its export and props)
- `src/game/items/item-icons.ts`, `src/game/items/item-icons.test.ts` (new: the pure parts, e.g.
  framing a model's bounds)
- `tests/e2e/jhola.spec.ts` (new)
- `.claude/briefs/P11-T4-jhola.md` (this file: tick steps, Resume Log)

Do **not** edit `App.tsx`, `GameRoot.tsx`, `PlayStores`, the stores, the inventory model or
service, `en.ts` (other than nothing: your strings go in `en-jhola.ts`), PROGRESS.md or any
dependency. If one of those needs a change, stop and write it under Blockers.

## Interfaces / contracts to honor
```ts
// Shown when play.overlay.getState().open?.id === 'jhola'. Render nothing otherwise.
export function Jhola(props: { play: PlayStores; settings: SettingsStore }): ReactElement | null;

// The inventory: read play.inventory (Inventory), act through the port at call time:
const inv = play.ports.inventory;          // InventoryService | null (null: no game mounted)
inv?.use(itemId): UseOutcome;              // { ok: true, use } | { ok: false, reason }
inv?.combine(a, b): CombineResult;         // { ok: true, inv, recipe } | { ok: false, reason }
// reasons: 'missing' | 'no-use' | 'no-target' | 'no-recipe' | 'no-room' → a short line of text

// Overlays (game/stores/overlay.store.ts):
openOverlay(play.overlay, 'examine', itemId);   // Examine (from the jhola: Esc comes back)
openOverlay(play.overlay, 'document', null);    // Letters: the reader's folder
closeOverlay(play.overlay);                     // a close button
// Tab / I (the `inventory` action) and Esc already open and close the jhola: don't also handle
// them in the DOM (you'd close it twice). Do preventDefault Tab's focus move while open.
// Gamepad: subscribe to play.overlay's `nav` ({ seq, dir }: up/down/left/right/confirm/back/alt);
// react when seq changes. Keys (arrows, Enter) and the mouse come to your DOM directly.

// Icons: play.icons is a store of { [itemId]: url }. ItemIcons (inside the Canvas) writes one
// URL per item in ITEMS once the game is warm (don't compete with the loading warm-up: start
// after the scene is drawing, e.g. useThree's gl plus a frame or two, or when play starts).
export function ItemIcons(props: { store: ItemIconsStore }): null;
```
- Item models: `createItemModel(def, assets)` (real size, resting on y = 0; dispose it). Frame each
  in its own small scene and camera (3/4 view from above), a warm key light and a fill, render to
  a `RenderTarget` (~256 px), read it back (`renderer.readRenderTargetPixelsAsync`), write a
  canvas, keep a URL (`toDataURL` or a blob URL; revoke blob URLs on unmount). A render target
  isn't tone-mapped or sRGB-encoded: convert to sRGB yourself (or render through a node output
  conversion) so the icons match the game's look. Must work on **both** backends
  (`?renderer=webgl` too). WebGPU's readback rows are padded to 256 bytes: check what three
  returns. Transparent background (alpha) so the cloth shows through.
- Strings: every visible text from `en.jhola` / `en.items`; item names `en.items[slug].name`, the
  Devanagari `def.nameHi`. Devanagari needs a font with it: the system's is fine, or `@font-face`
  for the existing `public/assets/fonts/mukta-bold-01/devanagari.woff2` (bold only). Don't add
  new font assets (the documents worker owns the asset manifest).
- Accessibility: the slots as a labelled grid or listbox with roving focus; each slot's label says
  the item, count and charges ("Torch cell, 2", "Matchbox, 7 matches left", "Empty"); actions are
  real `<button>`s; a polite live region announces outcomes. Colour is never the only signal.
- Performance: no per-frame React work; the overlay renders on store changes only. Rendering the
  icons happens once per item (cache by item id).

## Steps
- [x] s1. `ItemIcons` + `item-icons.ts`: render every item in `ITEMS` once, write `play.icons`;
  unit-test the pure framing (camera distance from bounds, etc.). Verify on both renderers by
  showing an icon `<img>` in the browser (Playwright MCP: `http://localhost:5173/?debug&level=world&spawn=dhaba`).
- [x] s2. The jhola layout and look: the cloth across the lower screen (CSS: woven texture via
  gradients or an SVG pattern, stitched edge, a little shadow; dark, warm, legible), 8 slots,
  the pouch, the two in-hand items, the detail panel (name, नाम, description, count/charges).
- [x] s3. Selection and actions: mouse (hover, click), keys (arrows to move, Enter to use, E or
  a button to examine, C to start a combine), gamepad `nav`; Use, Combine (select a second
  item; Esc or `back` cancels the combine, not the jhola), Examine, Letters; outcome text.
- [x] s4. Accessibility pass (labels, roles, focus on open, live region) and Reduce Motion (no
  animated entrance when `settings.accessibility.reduceMotion`).
- [x] s5. `tests/e2e/jhola.spec.ts` (state + DOM, CI-capable like `interaction.spec.ts`):
  `level=world&spawn=dhaba`; pick up the cells (`__DS__.interaction.use('poi:dhaba/item:cells')`),
  drain the torch (`__DS__.flashlight.setCharge(0.2)`), open the jhola (a real `Tab` keypress via
  `page.keyboard.press('Tab')`), the slot for the cells shows "2" and has an icon `<img>` with a
  non-empty `src` (local only if CI has trouble rendering icons: CI uses software GL, so allow the
  icon assertion to be skipped on CI with a comment), select it (click), Use → one cell left,
  the torch's charge back near 1 (`__DS__.state().flashlight.charge`), the world paused while open
  (`__DS__.state().time.minutes` unchanged over a second), close (`Tab`) → overlay closed.
- [x] s6. Runtime check: screenshots of the open jhola on `?renderer=webgpu` and `?renderer=webgl`
  (High, 22:00, the dhaba) with a few items picked up; no console errors. Put the screenshots'
  paths in the Resume Log.

## Acceptance criteria
- [x] Tab/I opens the jhola over a paused world; the 8 slots, the pouch and the in-hand torch and
  radio show with 3D-rendered icons on both renderers
- [x] Use, Combine (oil + diya; a cell into the torch or radio), Examine and Letters work by
  mouse, keyboard and gamepad `nav`; failures say why
- [x] Every control has an accessible name; slots announce item, count, charges
- [x] E2E `jhola.spec.ts` passes on webgl and webgpu locally (`pnpm exec playwright test
  tests/e2e/jhola.spec.ts --workers=2`)
- [x] `pnpm check` passes (run the whole thing: `pnpm typecheck` covers the app config, a bare
  `tsc` does not)
- [x] No console errors at runtime

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/jhola.spec.ts --workers=2
```

## Out of scope
- The examine view itself (P11.5), the documents reader (P11.6), placing items in the world
  (P11.9), the radio item (P11.7), saving (P12).
- Any change outside Files owned. New npm dependencies. New font or texture assets.

## Blockers
_(none for this brief; one change outside Files owned is needed at merge, for the orchestrator)_
- **`tests/e2e/assets.spec.ts` (not mine) turns flaky with the icons:** line 25 asserts the asset
  system's `refs` equal the viewer's own, right after Click to begin. ItemIcons now draws right
  after the loading warm-up and holds a prop's model (radio, diya) for the frames each is drawn,
  so `refs` read 53 against 52 in 4 of 12 local runs. Mitigated on my side (props drawn first, the
  model released as soon as its draw is submitted, `__DS__.state().icons.done` added), but the
  exact count stays racy. Proposed fix, verified 12/12 on webgl + webgpu from a scratch copy:
  insert before `const assets = await page.evaluate(...)` (line 24):
  ```ts
  // The jhola's icons (P11.4) hold a prop's model while each is drawn, just after loading.
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window.__DS__?.state() as { icons?: { done: boolean } } | undefined)?.icons?.done,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  ```

## Resume Log
- 2026-11-08 created by orchestrator
- 2026-11-08T21:26 s1 done: ItemIcons draws all 11 items (studio scene, analytic TSL environment instead of a PMREM, half-float MSAA target → AgX/sRGB quad → 8-bit readback, straight alpha, PNG data URLs) once the loading warm-up is over (icons done before Click to begin), else at play start; item-icons.ts framing/pitch/readback rows + 12 unit tests; verified: `pnpm check` → green (134 files, 1130 tests); browser (own script, dev on :5175) webgl + webgpu → 11/11 icons upright and identical, 0 slow frames in play, no console errors
- 2026-11-08T21:37 s2 done: Jhola (gate) → JholaPanel (cloth: woven madder/turmeric border, warp/weft gradients, running-stitch hem, sewn pockets; in hand as leather pads, 4×2 bag, 2-col pouch; detail with name, Mukta Devanagari नाम, description, count/charges; paper tags for counts and charges), JholaCell, JholaDetail, Jhola.module.css, jhola-model.ts (+11 tests), en-jhola.ts strings; the panel already carries s3's wiring (verified in s3); verified: `pnpm check` → green (135 files, 1141 tests); 1920×1080 screenshots webgl + webgpu at the dhaba 22:00 High, no console errors
- 2026-11-08T21:41 s3 done: verified the s2 wiring in the browser (own script, webgl + webgpu): I/Tab open; arrows move (spatial nav over cells and buttons; fixed: a lifted selection made its row neighbours count as below, +1 test); C → ← → Enter loads a cell into the torch (charge 0.1 → 1); Use button on cells (charge 0.2 → 1); oil + diya by C + click → diya, filled; dblclick payal → "There’s nothing to do with the payal on its own."; nail + payal → "…don’t go together."; Esc and pad B cancel a combine and keep the jhola; pad A uses / clicks the focused button; pad X examines (Esc comes back, selection remembered); L opens the document folder; Tab closes; no console errors
- 2026-11-08T21:47 s4 done: ARIA tree checked (dialog "Jhola: what you carry" → listbox → groups In hand / Jhola / Pouch (named by hidden labels) → options "Torch cell, 2", "Matchbox, 10 matches left", "Salt pouch, enough for 3 lines", "Empty", "Payal, in the pouch"; region with heading; buttons Use / Combine / Examine / Letters (0) / Close with aria-keyshortcuts); focus on the selection at open; starting a combine is announced in the live region; muted/faint text raised to ≥4.5:1; Reduce Motion (setting or system) → data-motion=reduced, no entrance animation, no transitions; verified: `pnpm check` → green; own a11y script on webgl + webgpu, no console errors
- 2026-11-08T21:55 s5 done: tests/e2e/jhola.spec.ts (pickup by `interaction.use`, torch to 0.2, real Tab, "Torch cell, 2" with a PNG data-URL icon (local only), hands and 7 empty pockets, 60+ frames with the clock still and sim paused, click + Use → cell×1 and charge > 0.95 with the message, Tab → closed, no console errors); verified: `playwright test jhola.spec.ts --workers=2` (own config on port 4183, see Notes) → 2 passed, then `--repeat-each=2` → 4 passed (webgl 25–55 s, webgpu 8 s), and `CI=1 … --project=webgl` (SwiftShader, Low, drawing off) → 1 passed (45 s); `pnpm check` → green
- 2026-11-09T02:33 s6 done: screenshots (1920×1080, High, 22:00, the dhaba, 8 pickups taken, torch at 0.2), no console errors or warnings on either renderer: `/private/tmp/claude-501/-Users-arunishrajput-Developer-02Projects-Dead-Signal/24947097-2f6d-49f3-ab66-f840043ef704/scratchpad/p11.4-jhola-webgpu.png`, `…/p11.4-jhola-webgl.png`, combine mode `…/p11.4-jhola-webgpu-combine.png`, after oil + diya `…/p11.4-jhola-webgpu-combined.png`, the icon sheets `…/p11.4-icons-webgpu.png`, `…/p11.4-icons-webgl.png` (same folder). Polish: the combine prompt moved to the hem (no layout jump; announced quietly), the detail reserves two description lines. Icons: drawn from the end of the warm-up (polled every 2nd frame: the warm-up's system lives 8–11 frames), props first, models released right after the draw's submission; measured 0 slow frames in play on both renderers. verified: `pnpm check` → green (135 files, 1141 tests); `playwright test jhola examine interaction smoke boot --workers=2` (own config) → 16 passed
- Notes for the orchestrator: (1) E2E here ran from a scratch Playwright config on port 4183 (`reuseExistingServer` on 4173 would have tested another worktree's build); the worktree's symlinked `node_modules` makes pnpm want to reinstall, so commands ran as `pnpm --config.verify-deps-before-run=false …`. (2) assets.spec.ts needs the change under Blockers before/at merge. (3) The icon tuning (`ICON` in `game/items/item-icons.ts`) could move to `content/tuning/` (not in Files owned). (4) The radio's and protections' systems on main close the jhola themselves on `item:used` (equipRadio, placing), which suits this panel: it re-renders nothing after closing. (5) Diya and filled diya share a model, so their icons are the same picture; the names tell them apart.
