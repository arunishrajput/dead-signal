---
id: P12-T5-title
task: P12.5
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-a94875af954f5e4e0"
created: 2026-11-09
---

# Brief: the title screen, a radio on a rainy windowsill, with its dial menu and the slot list

## Goal
The title (GDD §11): **a radio on a rainy windowsill**, at night. Tuning its dial selects
*Naya Khel* (New Game), *Jaari Rakhein* (Continue), *Load*, *Settings*, *Credits*; labels are
bilingual (Hindi in Devanagari or Roman as given, with English). It is the first thing the player
sees after the content warning, so it sets the tone: dark, wet, warm valve light, nothing that
reads as a web form. Build the dial menu as a **reusable component** (the pause menu, P12.7, puts
the same dial over static), the **save-slot list** (the title's Load here; the Deep Sthaan
shrine's save picker reuses it in P12.4) and the **credits** screen.

## Read first
- `CLAUDE.md` (architecture rules, DoD), `docs/CONVENTIONS.md` §2–§5, §7–§8
- `docs/GDD.md` §1–§3 (tone, 1997 Kumaon), §11 (UI/UX: diegetic first; the title and pause as a
  radio), §14 (cultural care)
- `docs/ARCHITECTURE.md` §11 (flow: actions, sessions), §17 (saves: `SaveSummary`, meta)
- `docs/PRD.md` §6.2 (time to title ≤ 5 s; initial JS ≤ 1.2 MB gzip, now ~141 KB: **the title
  lives in the entry chunk; no three.js, no R3F, no big assets on the title**), §6.5
- `src/app/App.tsx` (how `TitleScreen` and `CreditsScreen` are mounted, `notice`), the
  placeholders `src/app/screens/TitleScreen.tsx` (keep its export, props and `latestSave`),
  `CreditsScreen.tsx`, `Screen.module.css`, `BootScreen.tsx`
- `src/game/stores/flow.ts`, `flow.store.ts` (`send('newGame')`, `send({ type: 'loadGame', slot })`,
  `send('openSettings')`, `send('showCredits')`, `send('creditsComplete')`)
- `src/engine/save/manager.ts` (`SaveManager.list()`, `SaveSummary`), `src/content/tuning/save.ts`
  (`SaveSlotId`, `MANUAL_SLOTS`, `AUTOSAVE_SLOT`, `isSaveSlotId`)
- `src/content/strings/en.ts` + `en-title.ts` (yours), `src/ui/hud/RadioDial.tsx` + `.module.css`
  (the in-game radio's dial, for a consistent look), `src/ui/jhola/*` and `src/ui/map/*` (how the
  game draws tactile UI in DOM/SVG/CSS), `src/ui/documents/document-fonts.ts` (`@font-face` for
  the shipped fonts in `public/assets/fonts/`)
- `src/engine/input/gamepad.ts` (`pickGamepad`, `radialDeadzone`: pad helpers you can reuse)
- `public/credits.json` (every third-party asset: title, author, license, url, attribution)
- `tests/e2e/fixtures.ts` (`openGame`, `newGame`, `startGame`), `tests/e2e/boot.spec.ts`,
  `tests/e2e/save.spec.ts` (how a save is made and loaded in a spec)

## Files owned (ONLY these may be created or modified)
- `src/app/screens/TitleScreen.tsx`, `src/app/screens/CreditsScreen.tsx` (replace the
  placeholders; keep exports and props)
- `src/ui/title/**` (new: the scene, the radio, the rain, title audio)
- `src/ui/menu/**` (new: `DialMenu`, the menu's gamepad hook)
- `src/ui/saves/**` (new: `SlotList`)
- `src/content/strings/en-title.ts` (every string of the above; it's `en.title`)
- `tests/e2e/title.spec.ts` (new)
- `.claude/briefs/P12-T5-title.md` (this file: tick steps, Resume Log)

Do **not** edit `App.tsx`, `main.tsx`, the flow, the save code, `en.ts`, the fixtures, other
specs, PROGRESS.md, the asset manifest or any dependency. If one needs a change, stop and write
it under Blockers. Another worker builds the settings screen at the same time (it owns
`SettingsScreen.tsx`, `src/ui/settings/**`, `en-settings.ts`, `InteractionPrompt.*`).

## Interfaces / contracts to honor
```ts
// src/app/screens/TitleScreen.tsx (props as now):
export type TitleScreenProps = {
  readonly flow: FlowStore;
  readonly saves: SaveManager;            // saves.list(): readonly SaveSummary[]
  readonly settings: SettingsStore;       // volume, reduceMotion, language
  readonly notice: string | null;         // a failed load's message: show it, dismissable
  readonly onDismissNotice: () => void;
};
export function latestSave(list: readonly SaveSummary[]): SaveSummary | null; // keep (tested)

// Actions: New Game → send('newGame'); Continue → the latest 'ok' save:
//   send({ type: 'loadGame', slot }) (disabled, and says so, when there is none);
// Load → the slot list (load mode) → send({ type: 'loadGame', slot });
// Settings → send('openSettings'); Credits → send('showCredits').

// src/app/screens/CreditsScreen.tsx (props as now): onDone → back to the title (the App sends
// 'creditsComplete'), also when the roll ends.
export type CreditsScreenProps = { readonly onDone: () => void };

// src/ui/menu/DialMenu.tsx — reusable (the pause menu, P12.7, mounts it over static):
export type DialStation = {
  readonly id: string;
  readonly label: { readonly hi: string; readonly en: string };
  readonly disabled?: boolean;
  /** Why it's disabled, read to screen readers and shown on the dial ("No saves yet"). */
  readonly note?: string;
};
export type DialMenuProps = {
  readonly stations: readonly DialStation[];
  readonly onSelect: (id: string) => void;
  /** Esc / pad B; omit where there's nothing to go back to (the title). */
  readonly onBack?: () => void;
  readonly initial?: string;
  readonly reduceMotion: boolean;
  /** For the pause menu's static look; the title draws it on its radio. */
  readonly variant?: 'title' | 'pause';
  /** Called as the needle moves between stations (the title's tuning static). */
  readonly onTune?: (from: string | null, to: string) => void;
};
// Tuning: ←/→ (and ↑/↓), the mouse wheel over the dial, dragging the knob, a click on a station's
// mark, the pad's d-pad / left stick; Enter / Space / click / pad A selects; Esc / pad B backs.
// The needle glides between stations (snaps with Reduce Motion). Each station is a real control
// whose accessible name contains its English label (E2E clicks /New Game/, /Continue/, …).

// src/ui/menu/use-menu-pad.ts — polls navigator.getGamepads() on requestAnimationFrame while
// mounted (no input system exists on the title: the game's is in the game chunk), with repeat on
// hold, emitting 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back'. Reused by P12.7's pause.

// src/ui/saves/SlotList.tsx — reused by P12.4's shrine (save mode):
export type SlotListProps = {
  readonly mode: 'load' | 'save';
  /** From saves.list(). Load: every slot with a save, the autosave included, newest first.
   *  Save: the three manual slots in order, empty ones included ("Empty"); never the autosave. */
  readonly slots: readonly SaveSummary[];
  readonly onChoose: (slot: SaveSlotId) => void;
  readonly onBack: () => void;
  readonly reduceMotion: boolean;
};
// Each row: the thumbnail (data URL, may be missing: draw a placeholder), the chapter, the game
// time, the place and the real date saved. A 'damaged' summary shows as damaged (not choosable in
// save mode? It is: overwriting a damaged slot is how it gets replaced; in load mode choosing it
// lets the load fail and quarantine it, which the App reports). Meta the game writes (P12.4):
//   meta.chapter: number  (0 → "Prologue", n → "Night n")
//   meta.time: string     (game time "HH:MM")
//   meta.place: string    (a place name, may be '')
// Treat missing or odd meta gracefully (older saves).
```
- Look: a DOM/SVG/CSS + Canvas 2D scene, full screen: the window frame and its sill, rain running
  down the glass (drops that gather and slide; the night beyond, a far streetlight blurred by
  water), the radio on the sill (a 1990s Indian valve or transistor set: wooden or Bakelite
  cabinet, cloth grille, a lit dial window with the stations' marks, a red needle, a knob). The
  dial's glow and a faint warm spill on the sill are the light. The fonts in
  `public/assets/fonts/` are free to use (Lekton, Martel, Mukta, Kalam, Glegoo). No new assets.
- Motion: rain at a steady low cost (one canvas, ≤ ~1 ms a frame on an M-class Mac; pause it when
  the tab is hidden); with Reduce Motion (setting or `prefers-reduced-motion`), still rain
  streaks, no glide.
- Audio (optional, quiet): a short burst of tuning static as the needle crosses stations (Web
  Audio filtered noise, a few ms of fade), at `master × sfx` volume from settings; start the
  context on the first user gesture (the boot screen's Continue is one, but resume on a gesture
  in case). **No rain sound**: the owner rejected synthesized rain; it waits for recordings.
- Accessibility: the dial is a labelled `radiogroup` or `listbox` (roving focus), every station
  reachable by keyboard alone, the notice in `role="alert"`, visible focus, ≥ 4.5:1 text.
- Performance: no React re-render per animation frame (canvas and CSS animate; React only on
  selection changes).

## Steps
- [x] s1. `DialMenu` + `use-menu-pad` (pure parts in `.ts` with unit tests: station layout on the
  dial, needle position, wrap/stop at the ends, pad repeat timing).
- [x] s2. The title scene: window, rain canvas, radio, the dial in its window; `TitleScreen`
  wiring (New Game, Continue with the latest save, Load, Settings, Credits; the notice).
- [x] s3. `SlotList` (both modes; unit-test the pure parts: ordering, labels from meta,
  "Prologue"/"Night n", missing meta) and the title's Load view; `CreditsScreen` from
  `public/credits.json` (fetch it; asset credits grouped by license, plus the libraries the game
  runs on: three.js, React, Rapier, zustand, zod, idb-keyval…; a slow roll with Reduce Motion as
  a static list; Esc / Back / pad B returns).
- [x] s4. Title audio (optional) and the Reduce Motion / accessibility pass.
- [x] s5. `tests/e2e/title.spec.ts` (DOM and flow state; CI-capable, nothing 3D): New Game by
  keyboard only (→ loading); Continue disabled with no saves; with a save made in a game (see
  `save.spec.ts`: start, `__DS__.save.save('slot-2')`, reload) Continue loads it (flow `loading`,
  then `playing` after Click to begin) and Load lists it with its chapter and time; a simulated
  gamepad (`page.addInitScript` overriding `navigator.getGamepads` with a pad whose d-pad and A you
  press) tunes and selects; Settings opens the settings screen (`data-testid="settings-screen"`)
  and Back returns; Credits shows and returns; no console errors.
- [x] s6. Runtime check: screenshots of the title (1920×1080 and 1280×720), the Load list, the
  credits, with `?renderer=webgpu` and `?renderer=webgl` (the title draws no 3D, but boot runs on
  either); no console errors. Paths in the Resume Log.

## Acceptance criteria
- [x] The title is the radio on the rainy windowsill; tuning selects all five stations by
  keyboard, mouse and gamepad; labels bilingual
- [x] Continue loads the latest save; Load lists saves with thumbnail, chapter, time; a failed
  load's notice shows on return
- [x] `DialMenu`, `use-menu-pad` and `SlotList` are reusable as specified (P12.4, P12.7 use them)
- [x] E2E `title.spec.ts` passes on webgl and webgpu locally, and `CI=1 … --project=webgl`
- [x] `pnpm check` passes (the whole thing: `pnpm typecheck` covers the app config)
- [x] The entry chunk grows by less than ~40 KB gzip (`pnpm build` prints chunk sizes; compare
  with `main`); no console errors at runtime

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/title.spec.ts tests/e2e/boot.spec.ts --workers=2
```

## Notes for a worktree
- `playwright.config.ts` reuses any server on port 4173 locally, which may be another worktree's
  build: run E2E from a scratch copy of the config on its own port (e.g. 4185; don't commit it).
- The worktree's symlinked `node_modules` makes pnpm want to reinstall: run commands as
  `pnpm --config.verify-deps-before-run=false …`.
- `pnpm dev` on its own port too (`--port 5185`) for screenshots.

## Out of scope
- The pause menu (P12.7), the shrine and saving (P12.4), the settings screen (the other worker),
  the loading screen. New npm dependencies, new assets, changes outside Files owned.

## Blockers
_(none)_

## Follow-ups for the orchestrator (outside Files owned)
- `App.tsx`: pass `reduceMotion={useStore(settings, (s) => s.accessibility.reduceMotion)}` to
  `CreditsScreen` (new optional prop). Until then the credits follow only the system's
  `prefers-reduced-motion`; the title and the slot list follow the setting too.
- P12.4 (shrine): write `meta: { chapter, time: 'HH:MM', place }` and a thumbnail with each save
  (`__DS__.save.save` writes neither; the slot list shows "Saved game" and a placeholder for
  them). `SaveManager.read()` returns before its quarantine move settles: call `saves.idle()`
  before `saves.list()` (the title does) or a just-quarantined slot still lists as damaged.
- P12.7 (pause): `<DialMenu variant="pause" onBack={…}>` is styled and ready. It handles Esc in
  its toolbar (and on window while nothing has focus), calls `preventDefault()` and stops the
  React event: make sure `app/pause-controls.ts` doesn't also resume on the same Esc.
- The menu's feel constants (pad repeat 380/120 ms, glide, knob step) live in `ui/menu/dial.ts`
  and `menu-pad.ts` as UI-local constants (like `ui/map`); move them to `content/tuning` if wanted.
- Owner decision: the credits have no "made by" line (no real names besides third-party authors).

## Resume Log
- 2026-11-09 created by orchestrator
- 2026-11-09T09:54Z s1 done: `ui/menu/` DialMenu (toolbar of buttons with roving focus: the fixtures click `getByRole('button', /New Game/)`, so stations are buttons, not radios), dial.ts + menu-pad.ts pure with tests, use-menu-pad hook (rAF poll, held-at-mount ignored), menu-fonts.css; en-title strings for every P12.5 screen; verified: `pnpm check` → 153 files / 1304 tests passed, layers ok
- 2026-11-09T10:18Z s2 done: `ui/title/` TitleScene (painted window: fanlight + two casements, teak sill), RainWindow (3 canvases: static night with ridge, mast + red beacon, sodium lamp; animated rain sim `rain.ts` (tested) drawn by `rain-draw.ts`; static condensation with the wordmark wiped into the fanlight), Radio (teak valve set, cloth grille, brass badge, the DialMenu as its dial), `ui/menu/use-reduce-motion.ts`; TitleScreen wired (New Game, Continue = latest ok save or disabled 'No saves yet', Settings, Credits, the notice as role=alert); Load opens in s3; verified: `pnpm check` → 154 files / 1314 tests passed; dev screenshot at 1920×1080 (webgl), no console errors
- 2026-11-09T10:25Z s3 done: `ui/saves/` SlotList (cards: snapshot print, chapter/time/place in Kalam, saved date; load + save modes; roving ↑/↓, Esc/B back, pad) + `slot-list.ts` (tested: order, Prologue/Night n, odd meta, data-URL-only thumbnails); title Load view (back returns the needle to Load); CreditsScreen: fetches credits.json (zod-checked, grouped by license: OFL, CC0, Own), the libraries, a slow roll over the shaded window that ends back at the title, a still scrollable list with Reduce Motion, Esc/Back/pad B; CreditsScreenProps gains an optional `reduceMotion` (App passes nothing yet: only the system preference applies, see Blockers/follow-ups); verified: `pnpm check` → 156 files / 1333 tests passed; dev screenshots of the Load list (4 kinds of slot) and the roll, no console errors
- 2026-11-09T10:32Z s4 done: `ui/title/title-audio.ts` tuning static (band-passed noise + a sliding heterodyne whistle, 6 ms attack, 150 ms, master × sfx, context on first burst, resumed on a gesture, closed on unmount; envelope tested), wired to DialMenu `onTune`; a11y pass: contrast measured and noted per stylesheet (all text ≥ 4.6:1), knob pointer capture made best-effort (a stale pointer threw into the fatal handler), Reduce Motion checked live (`--glide` 0 s, still rain, no deal-in, credits as a still list); rain cost measured in-page at 1814×722: 0.1 ms median, 0.3 ms p95 per frame (budget ~1 ms); verified: `pnpm check` → 157 files / 1335 tests passed; wheel, knob drag, scale press and keys tune in the dev page with no console errors
- 2026-11-09T10:58Z s5 done: `tests/e2e/title.spec.ts`, 4 tests: keyboard-only New Game (→ loading), Continue disabled + 'No saves yet', dial end stops; a fake standard pad (addInitScript; a tap holds a button for exactly one `getGamepads()` read, so slow frames can't turn it into a repeat) tunes, opens Load, backs out, opens Settings (settings-screen; its Back returns), Credits by mouse (libraries + assets) and back by Esc and by Back; a game save (`__DS__.save.save('slot-2')` + the meta and a picture P12.4 will write) → reload → Continue enabled and tuned → Load card shows Slot 2 / Night 2 / 23:40 / The dhaba / the JPEG → Continue → loading → Click to begin → playing; a damaged slot chosen → notice (role=alert) → OK → slot empty. Fixed on the way: the title lists after `saves.idle()` (the quarantine move is fire-and-forget, so a fresh title still listed the damaged slot); verified: scratch config (port 4185, `dist-test/p125`) `playwright test title.spec.ts boot.spec.ts --workers=2 --repeat-each=3` → 48 passed (webgl + webgpu); `CI=1 … title.spec.ts --project=webgl` → 4 passed (11.3 s); `pnpm check` → green
- 2026-11-09T11:08Z s6 done: screenshots (dev server, 0 console errors on the final pages) in the worktree's `test-results/p12-5/`: `title-webgpu-1920.png`, `title-webgpu-1280.png`, `title-webgl-1920.png`, `title-webgl-1280.png`, `load-webgpu-1920.png`, `load-webgl-1920.png` (autosave, a save with thumbnail, one without meta, a damaged one), `credits-webgpu-1920.png`, `credits-webgl-1920.png`; English dial labels raised to ≥ 10.5 px after the 1280×720 look. Entry chunks (gzip, `vite build`, vs main): index.js 29.24 → 41.41 KB, the shared store chunk 48.96 → 49.76, CSS 8.37 → 13.40: +18 KB initial (limit ~40). verified: final `playwright test title.spec.ts boot.spec.ts --workers=2` → 16 passed (webgl + webgpu), `CI=1 … --project=webgl` → 4 passed, `pnpm check` → 157 files / 1335 tests passed
