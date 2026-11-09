---
id: P12-T6-settings
task: P12.6
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: worktree-agent-a137d3ad3be4adb75
created: 2026-11-09
---

# Brief: the settings menu, every option live and persisted

## Goal
The settings screen (BUILD_PLAN P12.6, GDD §11, PRD §6.5): graphics, audio, controls (with a
rebinding UI), accessibility and a language stub. **Every setting applies live and persists**
(the store already persists every change to IndexedDB: `game/save/settings-persistence.ts`). It
opens from the title and from the pause menu (the game scene is then mounted behind it, so
changes show at once). It should feel like part of a 1997 radio-repair world (a service card, a
dark panel with stamped labels), not a web form, while staying a fast, legible, keyboard-first
menu.

## Read first
- `CLAUDE.md` (architecture rules, DoD), `docs/CONVENTIONS.md` §2–§5, §7–§8
- `docs/GDD.md` §7.1 (camera, FOV), §11 (UI/UX, the accessibility list), §14
- `docs/PRD.md` §6.1 (tiers), §6.5 (accessibility)
- `docs/ARCHITECTURE.md` §7 (the settings store), §9.5 (quality tiers, benchmark, dynamic
  resolution), §11 (flow: `openSettings` / `closeSettings`), §13 (input, bindings), §16 (audio
  buses)
- `src/game/stores/settings.store.ts` (`SettingsSchema`: every field, `update(patch)`, `reset()`),
  `src/content/tuning/settings.ts` (ranges), `src/content/input/bindings.ts` (`ACTIONS`,
  `DEFAULT_BINDINGS`, `MAX_BINDINGS_PER_ACTION`), `src/engine/input/codes.ts` (`InputCode`,
  `isInputCode`), `src/engine/input/input.ts` (how codes are named: `key:KeyW`, `mouse:0`,
  `pad:a`…), `src/engine/render/quality.ts` (tiers)
- `src/app/App.tsx` (how `SettingsScreen` mounts: `inGame`, `onClose`), the placeholder
  `src/app/screens/SettingsScreen.tsx` (keep its export and props), `Screen.module.css`,
  `src/app/useRenderSetup.ts` (the tier follows `settings.quality` live; the renderer choice only
  at boot), `src/app/pause-controls.ts` (`rawMouse` takes effect at the next pointer lock)
- `src/ui/hud/InteractionPrompt.tsx` + `.module.css` (yours: colour-blind-safe glyphs), the
  `prompts` setting already hides it
- `src/ui/subtitles/Subtitles.tsx` (reads `subtitles.size/background`), `src/content/strings/en.ts`
  (`en.prompt.glyphs`, action names if any) + `en-settings.ts` (yours)
- `tests/e2e/fixtures.ts`, `tests/e2e/audio.spec.ts` (volume settings), `tests/e2e/player.spec.ts`
  (Reduce Motion via `__DS__.settings.update`)

## Files owned (ONLY these may be created or modified)
- `src/app/screens/SettingsScreen.tsx` (replace the placeholder; keep export and props)
- `src/ui/settings/**` (new)
- `src/content/strings/en-settings.ts` (every string of the above; it's `en.settings`)
- `src/ui/hud/InteractionPrompt.tsx`, `src/ui/hud/InteractionPrompt.module.css` (glyphs only)
- `tests/e2e/settings.spec.ts` (new)
- `.claude/briefs/P12-T6-settings.md` (this file: tick steps, Resume Log)

Do **not** edit `App.tsx`, the settings store or schema, the persistence, `en.ts`, the fixtures,
other specs, PROGRESS.md or any dependency. If a setting needs a schema or system change, stop and
write it under Blockers (the orchestrator adds it). Another worker builds the title screen at the
same time (it owns `TitleScreen.tsx`, `CreditsScreen.tsx`, `src/ui/title/**`, `src/ui/menu/**`,
`src/ui/saves/**`, `en-title.ts`).

## Interfaces / contracts to honor
```ts
// src/app/screens/SettingsScreen.tsx (props as now):
export type SettingsScreenProps = {
  readonly settings: SettingsStore;   // useStore(settings, selector); settings.getState().update(patch)
  readonly inGame: boolean;           // opened from the pause menu (scene mounted behind)
  readonly onClose: () => void;       // Back / Esc / pad B
};
// Keep data-testid="settings-screen" and a button named "Back".
```
Every field of `SettingsSchema`, grouped:
- **Graphics:** `quality` (`auto` + the four tiers; show what `auto` resolved to if known:
  `benchmarkTier`), `renderer` (`auto` / `webgpu` / `webgl`: applies on the next start, say so),
  `motionBlur` (Ultra only; disabled with Reduce Motion), `dynamicResolution`, "Rerun the
  benchmark" (sets `benchmarkTier: null`; it runs at the next game start on `auto`), `fovDeg`.
  A tier switch recompiles every lit material (1–7 s on WebGL, Known Issues): show "Applying…"
  from the change until two animation frames have run after it (the compile blocks the main
  thread, so the frames after it mark its end).
- **Audio:** `volume.master/music/sfx/ambience/voice` (sliders, 0–100 %).
- **Controls:** `mouseSensitivity`, `invertY`, `rawMouse` (note: "applies when the mouse is next
  captured"; off by default, feels very different on a trackpad), `controls.toggleCrouch`,
  `controls.toggleSprint`, and **rebinding**: every action in `ACTIONS` with a readable name
  (strings in `en-settings.ts`), its current codes (overrides or `DEFAULT_BINDINGS`), "press a key"
  capture for keyboard keys and mouse buttons (Esc cancels the capture; it can't be bound) and
  gamepad buttons (poll `navigator.getGamepads()` during capture), up to
  `MAX_BINDINGS_PER_ACTION`, remove one, reset one (`update({ bindings: { [action]: undefined } })`),
  reset all. Warn (don't refuse) when a code is already bound to another action.
- **Accessibility:** `subtitles.enabled/size/background`, `accessibility.reduceMotion`,
  `.photosensitivity`, `.colorBlindGlyphs`, `.mouseSmoothing`, `.gentle` ("slower chases, more
  supplies": stored now, the creatures read it from P13), `prompts`.
- **Language:** `language` (`en`, `hi`): a stub; English is what exists, Hindi says "coming".
- "Reset everything to defaults" (`reset()`), with a confirm step that is not a browser dialog.

**Colour-blind-safe glyphs** (`accessibility.colorBlindGlyphs`, GDD §11): the interaction prompt
and its hold ring must never rely on hue alone (red/green); with the option on, use shape and
pattern (e.g. a filled vs outlined dot, a dashed hold ring, higher contrast). Read the setting in
`InteractionPrompt` (it already receives `settings`).

- Look: a dark, warm "service card" (stamped headings, a thin rule, Lekton or Martel for labels,
  the fonts in `public/assets/fonts/`), sections as tabs or a scroll with a side index; native
  inputs (range, checkbox, select, button) styled, so keyboard and screen readers work; visible
  focus; ≥ 4.5:1 contrast. Reduce Motion: no animated transitions.
- Over a paused game (`inGame`): a translucent panel so the frozen frame shows (FOV and tier
  changes visible behind it).
- No per-frame React work; one `useStore` per section with selectors.

## Steps
- [x] s1. The screen's frame: sections, navigation (keyboard: Tab/arrow keys, Esc = Back;
  pad: d-pad/A/B via a small `navigator.getGamepads()` poll while open), Back.
- [x] s2. Graphics, Audio, Accessibility, Language sections; the "Applying…" tier switch; unit
  tests for the pure parts (labels, percent ↔ gain, ranges).
- [x] s3. Controls and the rebinding UI (pure parts in `.ts` with tests: a code's readable label
  "W", "Left mouse", "Pad A"; conflicts; the effective list per action).
- [x] s4. Colour-blind-safe glyphs in the interaction prompt.
- [x] s5. `tests/e2e/settings.spec.ts` (DOM + `__DS__`; CI-capable): from the title (boot →
  Continue → the title's Settings button: name contains "Settings") change one setting of each
  kind through the UI (a slider, a checkbox, a select, a rebind by pressing a key) and see it in
  `__DS__.settings.get()`; reload the page and see every change persisted; then from a running game
  (`startGame`, Esc → pause → the pause screen's settings entry is P12.7's: open settings with
  `__DS__.flowSend('openSettings')` from `paused` instead) change FOV and master volume, Back
  returns to `paused`; resume (`__DS__.flowSend('resume')`) and see the camera's FOV follow
  (`__DS__.state().camera.fovDeg`; the rig may only update while simulating) and the audio's
  master follow (`audio.spec.ts` shows how); no console errors.
- [x] s6. Runtime check: screenshots of each section from the title and over a paused game on
  `?renderer=webgpu` and `?renderer=webgl`; the prompt with colour-blind glyphs on; no console
  errors. Paths in the Resume Log.

## Acceptance criteria
- [x] Every setting in `SettingsSchema` has a control; each applies live and persists across a
  reload (E2E)
- [x] Rebinding works for keys, mouse buttons and pad buttons; reset one / all
- [x] A tier switch shows "Applying…" until the recompile is over
- [x] Colour-blind-safe glyphs change the prompt and hold ring
- [x] E2E `settings.spec.ts` passes on webgl and webgpu locally, and `CI=1 … --project=webgl`
- [x] `pnpm check` passes (the whole thing); no console errors at runtime

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/settings.spec.ts tests/e2e/interaction.spec.ts --workers=2
```

## Notes for a worktree
- `playwright.config.ts` reuses any server on port 4173 locally, which may be another worktree's
  build: run E2E from a scratch copy of the config on its own port (e.g. 4186; don't commit it).
- The worktree's symlinked `node_modules` makes pnpm want to reinstall: run commands as
  `pnpm --config.verify-deps-before-run=false …`.
- `pnpm dev` on its own port too (`--port 5186`) for screenshots.
- The title screen is a placeholder in your tree (the other worker replaces it): its Settings
  button's name contains "Settings"; don't depend on more of it.

## Out of scope
- The title, the pause menu, saving. New settings fields or wiring settings into systems that
  don't read them yet (gentle mode, language): those are stored only. New npm dependencies, new
  assets, changes outside Files owned.

## Blockers
_(none)_

## Follow-ups for the orchestrator
- **FOV behind the menu:** the camera rig (`game/player/camera-rig.system.ts`, `update` phase) applies `fovDeg` only while simulating, so over a paused game a FOV change shows on resume, not behind the card (tier changes do show live). To show it at once, apply the FOV setting in a phase that runs while paused (`lateUpdate`). Not in this brief's files.
- **Specs naming Back:** `getByRole('button', { name: 'Back' })` also matches "Move back"'s Remove/Reset buttons while the Controls section is open: use `{ name: 'Back', exact: true }`.
- **fixtures.ts:** `DebugHook` lacks `flowSend`, the full `settings.get()` shape and `audio.engine.master`; `settings.spec.ts` uses local casts. Worth adding there.
- **Docs:** ARCHITECTURE §7/§13 could note the settings menu (`ui/settings`: Esc taken at the window's capture phase before the pause controls; heavy changes via `useHeavyApply`; rebind capture owns all input while waiting; pad Start/Home reserved).
- **Worktree notes:** the dev server in a worktree can't serve three's KTX2 transcoder through the symlinked `node_modules` (403 from `@fs`), so world checks there need the test build. The Playwright MCP browser is shared between parallel workers (the title worker's run navigated it to :5185 mid-check): parallel briefs should verify with private scripts.

## Resume Log
- 2026-11-09 created by orchestrator
- 2026-11-09T04:25Z s1 done: SettingsMenu frame (service card, vertical tablist index, footer with Back + reset confirm), window capture-phase Esc (beats the pause controls), arrow-key row/column nav (`menu-focus.ts`), pad poll (`usePadNav`, pure `menu-nav.ts`: edges, repeat, buttons held at open ignored), stub sections; verified: `pnpm check` → 152 files / 1287 tests ✔, layers ✔; dev server :5186 webgl: arrows switch sections, Esc → title, fake pad RB/LB/B switch sections and close ✔
- 2026-11-09T04:31Z s2 done: Toggle/Range/Select/Action field rows (native inputs restyled, `SettingsFields.module.css`), Graphics (quality via `useHeavyApply`: note drawn 2 frames, change applied, note kept 2 frames after; auto hint from `benchmarkTier`; renderer next start; motion blur disabled under Reduce Motion; dynamic resolution; Measure again; FOV), Audio (5 volumes, %), Accessibility (subtitles ×3, reduce motion, photosensitivity, glyphs, smoothing, gentle, prompts), Language stub; pure `settings-model.ts` + tests (percent↔gain, log sensitivity, option lists exhaustive vs the schema); verified: `pnpm check` → 153 files / 1298 tests ✔; dev :5186 webgl screenshots of Graphics/Audio/Accessibility, arrow nav rows ✔
- 2026-11-09T09:30Z s3 done: Controls (log-scale sensitivity, invert Y, raw mouse, toggle crouch/sprint) + `RebindTable` (chips with ×, Add → capture, Reset one, Reset all; conflicts dashed + ⚠ + note, warn not refuse; Ctrl/⌘ note) + `useBindingCapture` (window capture-phase keys/mouse/wheel, pad poll with buttons held at start ignored; Esc, pad Start or Cancel cancels; the captured press's keyup/click/context menu swallowed); pure `bindings-model.ts` + tests (labels, codes the schema keeps, patches, conflicts); fixed the card's height (a long section pushed it off screen); verified: `pnpm check` → 154 files / 1312 tests ✔; headless Chromium on dev :5186 (`.playwright-mcp/p12-6/rebind.mjs`, untracked): key J, Space (no restart), middle + right mouse, wheel up, fake-pad Y, Esc/Start/Cancel cancel, full list disables Add, reset one/all, Esc then closes, 0 console issues ✔. Note: the Playwright MCP browser is shared with the other worker; runtime checks use private scripts
- 2026-11-09T09:55Z s4 done: `InteractionPrompt` reads `accessibility.colorBlindGlyphs` (`data-glyphs="shapes"`): bigger dot ringed in black, a hollow slashed dot for Locked, a dashed hold track under a heavier solid fill, pure white ink, backed key caps; default look unchanged; verified: `pnpm check` → 154 files / 1312 tests ✔; test build on :4186 (dev server can't serve three's KTX2 transcoder through the worktree's symlinked node_modules: a worktree artefact), dhaba locked door + a diya placed mid-hold, glyphs off/on, webgl and webgpu, 0 console errors; crops in the worktree's ignored `.playwright-mcp/p12-6/p12-6-prompt-*.png`
- 2026-11-09T10:10Z s5 done: `tests/e2e/settings.spec.ts` (2 tests): title → Settings: quality select ("Applying…" seen by a MutationObserver, then cleared), Music slider, Reduce motion checkbox, Subtitle size select, Add for Jump + KeyJ; Esc → title; the IndexedDB record polled, then a reload keeps all five; over a paused greybox game (Esc → paused, `flowSend('openSettings')`): FOV 90 + master 50 %, Back (exact) → paused, resume → `camera.fovDeg` ≈ 90 and the master gain ≈ 0.5; no console errors; verified (scratch config `.playwright-mcp/p12-6/playwright.p12-6.config.ts`, port 4186, untracked): `playwright test settings.spec interaction.spec --workers=2` → 6/6 ✔ (webgl + webgpu); `CI=1 … settings.spec --project=webgl` → 2/2 ✔; `pnpm check` ✔
- 2026-11-09T10:25Z s6 done: test build on :4186, headless Chromium (`.playwright-mcp/p12-6/sections.mjs`, `reset.mjs`, untracked): all five sections from the title and over a paused world game (bazaar, 21:40, drizzle) on webgpu and webgl; tier switch High → Low over the game: "Applying…" up 353 ms (webgpu) and 10 235 ms (webgl, the recompile), tier low after; Esc from the menu → `paused` (not resumed); Reset everything: confirm step, Esc cancels it (focus back on the button), Reset restores defaults; 0 console errors on either renderer. Screenshots (ignored, in the worktree): `.playwright-mcp/p12-6/p12-6-{title,paused}-{graphics,audio,controls,accessibility,language}-{webgpu,webgl}.png`, `p12-6-paused-after-tier-*.png`, `p12-6-reset-confirm.png`, `p12-6-s3-controls.png`, `p12-6-prompt-{open,locked,hold}-*-{webgl,webgpu}.png`
