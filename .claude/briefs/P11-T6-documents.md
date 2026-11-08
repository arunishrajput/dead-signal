---
id: P11-T6-documents
task: P11.6
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: worktree-agent-ad5649094f80bb090
created: 2026-11-08
---

# Brief: the documents reader: paper styles, Devanagari + English, the letters folder

## Goal
Kalaghat speaks through paper (GDD §10: about 40 letters, ledger pages, PHC files, telegrams,
diaries, posters, "in Devanagari with an English translation toggle and different handwriting and
typewriter styles"). Build the reader overlay and its content format: a document shows as a sheet
in one of three paper styles (handwritten, typed, printed), in the script it was written in, with a
toggle to the other; the letters folder lists what the player has collected and opens each. Ship
three sample documents (one per style, at least one written in Hindi and one in English) whose
text renders with the right fonts in both scripts.

## Read first
- `CLAUDE.md` (architecture rules, DoD, layers: `content` imports only zod and types; `ui` may
  import `game`, `content`, `generated`, and `engine` as types only), `docs/CONVENTIONS.md` §1–§2,
  §7–§8
- `docs/GDD.md` §3 (characters), §10 (narrative delivery), §11 (UI/UX), §14 (cultural care: no
  real brands or organisations; *Jan Vani* is fictional; grief handled seriously)
- `docs/ARCHITECTURE.md` §11 (the Overlays paragraph, P11.3b), §14, §18 (assets at runtime)
- `docs/ASSETS.md` (the pipeline, licences, the credits ledger) and `assets/manifest.json`,
  `assets/fetch.lock.json` (how `font/kalam-bold-01` and `font/mukta-bold-01` came from
  `@fontsource` on jsDelivr), `src/generated/assets.ts`
- `src/game/stores/play-stores.ts`, `src/game/stores/overlay.ts`, `overlay.store.ts` (open,
  `from`, `nav`), `src/game/stores/inventory.store.ts` (`Inventory.letters`: document ids)
- `src/ui/documents/DocumentReader.tsx` (the stub, mounted by `App` while playing),
  `src/ui/subtitles/Subtitles.tsx` + CSS (UI patterns)
- `tests/e2e/fixtures.ts`, `tests/e2e/interaction.spec.ts` (E2E patterns)

## Files owned (ONLY these may be created or modified)
- `src/ui/documents/**` (keep `DocumentReader`'s export name and props)
- `src/content/documents/**` (new: the documents, `index.ts` with `DOCUMENTS` and a lookup)
- `src/content/schemas/document.schema.ts` (new)
- `src/content/strings/en-documents.ts` (spread into `en.documents`; every reader string)
- Font assets: `assets/manifest.json`, `assets/fetch.lock.json`, `src/generated/assets.ts`,
  `public/assets/fonts/<new ids>/**`, `public/credits.json`, `docs/ASSETS.md` (its ledger/credits)
- `tests/e2e/documents.spec.ts` (new), unit tests next to your new modules
- `.claude/briefs/P11-T6-documents.md` (this file: tick steps, Resume Log)

Do **not** edit `App.tsx`, `GameRoot.tsx`, the stores, the inventory, `en.ts`, PROGRESS.md or any
npm dependency. If one of those needs a change, stop and write it under Blockers.

## Interfaces / contracts to honor
```ts
// content/schemas/document.schema.ts (zod; content imports only zod and types)
export type DocumentId = `doc:${string}`;
export const DocumentDefSchema = z.object({
  id: /* doc:<kebab-slug> */,
  style: z.enum(['handwritten', 'typed', 'printed']),
  /** The script it was written in: shown first. */
  original: z.enum(['hi', 'en']),
  title: z.object({ hi: z.string().min(1), en: z.string().min(1) }),
  /** Paragraphs in each script (the same count). */
  body: z.object({ hi: z.array(z.string().min(1)).min(1), en: z.array(z.string().min(1)).min(1) }),
  /** Optional: who, when (as written on the page), the tale it belongs to and a story flag (P15). */
  from: z.object({ hi: z.string(), en: z.string() }).optional(),
  date: z.string().optional(),
  tale: z.string().optional(),
  flag: z.string().optional(),
});
// content/documents/index.ts
export const DOCUMENTS: ReadonlyMap<DocumentId, DocumentDef>;
export function documentDef(id: DocumentId): DocumentDef;   // throws on unknown

// ui/documents/DocumentReader.tsx: shown when play.overlay.getState().open?.id === 'document'.
//   subject = a document id → that sheet; subject = null → the letters folder (play.inventory's
//   `letters`, in collection order; empty: a line saying so). Picking one shows it; back returns
//   to the folder. Esc is handled by the pause controls (closes, or returns to the jhola when
//   opened from it): don't also close on Esc in the DOM.
// Gamepad: play.overlay's `nav` ({ seq, dir }); keys and the mouse come to your DOM directly.
// Avoid keys the game binds to overlays: Tab and I (jhola), M (map).
```
- Text lives in the documents (they are content, in both of their scripts); the reader's own
  labels (Letters, Show in English / हिंदी में देखें, Back, an empty folder line) go in
  `en-documents.ts`.
- Fonts (OFL or Apache 2.0, from `@fontsource` packages on jsDelivr through `pnpm assets:fetch`
  / `assets:build`, recorded in the manifest, the lock, `credits.json` and ASSETS.md):
  handwritten: Kalam Regular (Latin + Devanagari; only Bold is in the repo now); typed: a
  typewriter face for Latin (e.g. Special Elite) and a Devanagari face that reads as typed (e.g.
  Sarala or another fontsource family with Devanagari); printed: a book face with Devanagari
  (e.g. Tiro Devanagari Hindi, or Noto Serif Devanagari). Load them with CSS `@font-face` from the
  asset registry's URLs (`generated/assets.ts`, under Vite's `import.meta.env.BASE_URL`), with
  `unicode-range` per script file, so each script falls to the right file.
- Paper styles in CSS: handwritten (ruled, slightly foxed, ink with a little irregularity),
  typed (carbon-copy grey ribbon on thin paper, a stamp or punch holes), printed (newsprint with
  a column rule). Readable first: the text is real DOM text (screen readers, zoom), at a size the
  subtitles settings would call medium or larger, never baked into images.
- Sample documents (three, fictional, GDD §14): a handwritten letter in Hindi from Sharda to Bhola
  (warm, wry; 1986, before the Night; no story spoilers beyond GDD §3), a typed telegram or
  station circular in English from the Jan Vani monitoring station, and a printed cutting from a
  fictional hill newspaper in Hindi. Each has its translation. Keep them short (2–4 paragraphs).
  Hindi in natural Devanagari as a Kumaoni-region speaker of 1986 would write it, not a word-by-
  word translation of the English.

## Steps
- [x] s1. The schema, `content/documents/` with the three samples, a unit test (every document
  parses; ids unique; both scripts have the same paragraph count; the Devanagari bodies contain
  Devanagari and the English ones don't).
- [x] s2. The fonts through the asset pipeline (`pnpm assets:fetch --only …`, `pnpm assets:build
  --only …`, `pnpm assets:validate`), credits and ledger updated.
- [x] s3. `DocumentReader`: the three paper styles, the script toggle (button + a key), the
  folder list and back, gamepad `nav`, Reduce Motion respected, focus on open, labels.
- [x] s4. `tests/e2e/documents.spec.ts` (state + DOM, CI-capable): `level=world&spawn=dhaba`;
  `__DS__.inventory.addLetter(id)` for the three; `__DS__.overlay.open('document', null)` → the
  folder lists three titles; open the Hindi letter: its text contains Devanagari and
  `document.fonts.check()` is true for its family once `document.fonts.ready` resolves; toggle →
  English text; back → the folder; close (`__DS__.overlay.close()`).
- [x] s5. Runtime check: screenshots of each style in both scripts on `?renderer=webgpu` and
  `?renderer=webgl` (the overlay is DOM, but the game behind it renders); no console errors.
  Put the screenshots' paths in the Resume Log.

## Acceptance criteria
- [x] Three sample documents (handwritten, typed, printed) render with their own fonts in
  Devanagari and in English, toggled in place
- [x] The letters folder lists the collected documents and opens each
- [x] Mouse, keyboard and gamepad `nav` work; text is selectable DOM text; labels on controls
- [x] Fonts credited (ASSETS.md, credits.json), `pnpm assets:validate` passes
- [x] E2E `documents.spec.ts` passes on webgl and webgpu locally (`--workers=2`)
- [x] `pnpm check` passes (the whole thing: `pnpm typecheck` covers the app config)
- [x] No console errors at runtime

## Verification commands
```bash
pnpm assets:validate
pnpm check
pnpm exec playwright test tests/e2e/documents.spec.ts --workers=2
```

## Out of scope
- Papers lying in the world to read (the orchestrator wires `read` interactables after merge),
  tales and the tale register (P15), story flags (P15), the jhola (P11.4).
- Any change outside Files owned; new npm dependencies.

## Blockers
_(none)_

## Resume Log
- 2026-11-08 created by orchestrator
- 2026-11-08T16:36 s1 done: document.schema.ts (DocumentId, styles, scripts, same-paragraph refine, unique ids), content/documents/{letters,station,press,index}.ts (doc:sharda-to-bhola handwritten hi, doc:monitoring-circular-1008 typed en, doc:darpan-kalaghat-emptied printed hi), test in src/ui/documents/documents-content.test.ts (content may import only zod, so the test sits in ui); verified: pnpm check → 134 files / 1130 tests passed, layers ok
- 2026-11-08T16:40 s2 done: font/kalam-regular-01 (Kalam 400, latin+devanagari), font/lekton-regular-01 (Lekton 400, latin), font/glegoo-regular-01 (Glegoo 400, devanagari), font/martel-regular-01 (Martel 400, latin+devanagari); printed headlines reuse font/mukta-bold-01. Special Elite / Tiro Devanagari Hindi could not build: fontRanges in scripts/assets/providers.ts (not owned) misparses hyphenated package names (subset key `elite-latin`); recorded in ASSETS.md, worked around with one-word families. Worktree build used a copy of the main tree's assets-src/.build-cache.json (the main tree's cache lacks the 4 new entries: run `pnpm assets:fetch --only …` + `pnpm assets:build --only …` there after merge); verified: assets:fetch → 4 fetched; assets:build → 4 built, 117 cached, budgets ok (total 32.3 MB); assets:validate → valid (121 entries); pnpm check → 1130 tests passed
- 2026-11-08T16:58 s3 done: ui/documents/{DocumentReader,LettersFolder,DocumentSheet}.tsx + CSS modules, document-fonts.ts (@font-face from the registry with unicode-range per subset, injected as one <style> while play lasts; PAPER_FONTS per style), reader-nav.ts (pure view/key/pad mapping), en-documents.ts labels. Folder ⇄ sheet by writing play.overlay's subject with setState (keeps `from`, so Esc still returns to the jhola); script toggle button + L + pad X; Backspace/pad B back; pad d-pad scrolls; Reduce Motion (setting or media query) drops the lay-down and ink fade; text ≥ 1.15rem (large subtitles → 1.5rem); focus on open (slip or page); z-index 5 under the subtitles. Unit tests document-fonts.test.ts, reader-nav.test.ts; verified: pnpm check → 136 files / 1143 tests passed; runtime on the worktree dev server (both renderers): folder lists 3, each style opens and toggles, faces loaded Kalam 400, Lekton 400, Glegoo 400, Martel 400, Mukta 700. (The dev server in a worktree with a symlinked node_modules 403s the basis transcoder under /@fs: an environment artifact, not the reader; final console check is on the test build, s5.)
- 2026-11-08T17:12 s4 done: tests/e2e/documents.spec.ts (dhaba spawn; addLetter ×3; folder lists 3 titles in filing order; the Hindi letter is Devanagari with Kalam 400 loaded and fonts.check true after fonts.ready; button → English, L → Hindi; Back → folder on the same slip; pad nav down/confirm/alt/back through the typed circular with Glegoo loaded; world time unchanged; debug close; no console errors). Run on a private port: a throwaway config outside the repo extends playwright.config.ts with baseURL/webServer on 4179 (4173 has reuseExistingServer locally, so it could test another tree's build); verified: --workers=2 → webgl ✓ (51 s) + webgpu ✓ (7.5 s), 2 passed (first --workers=2 try: webgl timed out at Click to begin under the shared GPU, passed alone with --workers=1, then both passed with --workers=2); CI=1 --project=webgl (software GL, draw off) → 1 passed (44.8 s); pnpm check → green
- 2026-11-08T17:20 s5 done: runtime on the worktree's test build (vite preview of dist-test on :4179; the dev server in a worktree with a symlinked node_modules 403s three's basis transcoder under /@fs, an environment artifact), 1600×900, both renderers: folder, then each paper opened from it in its original script, L to the other, Backspace back; faces loaded: Kalam 400, Lekton 400, Glegoo 400, Martel 400, Mukta 700; console errors: [] on webgl and on webgpu. Empty folder: its line shows and Close takes focus; an unknown subject (doc:no-such-page) shows the folder; errors []. Screenshots in /private/tmp/claude-501/-Users-arunishrajput-Developer-02Projects-Dead-Signal/24947097-2f6d-49f3-ab66-f840043ef704/scratchpad/p11.6-shots/: webgl-folder.png, webgl-folder-empty.png, webgl-handwritten-hi.png, webgl-handwritten-en.png, webgl-typed-en.png, webgl-typed-hi.png, webgl-printed-hi.png, webgl-printed-en.png, and the same seven as webgpu-*.png.
- For the orchestrator: (1) after merging, run `pnpm assets:fetch --only font/kalam-regular-01,font/lekton-regular-01,font/glegoo-regular-01,font/martel-regular-01` and `pnpm assets:build --only` the same ids in the main tree, so its local assets-src/.build-cache.json knows them (outputs are committed; a later `--only` build would otherwise stop with "not built yet"). (2) Follow-up outside this brief's files: `fontRanges` in scripts/assets/providers.ts keys subsets by the CSS comment `<pkg>-<subset>-<weight>-normal` with `[a-z0-9]+-` for the package, so hyphenated Fontsource packages (special-elite, tiro-devanagari-hindi, noto-serif-devanagari) misparse; matching the known subset names at the end (`-(latin-ext|latin|devanagari)-\d{3}-normal`) would fix it, and Special Elite could then replace Lekton (one manifest entry plus PAPER_FONTS.typed). (3) The reader moves between folder and sheet by `play.overlay.setState({ open: { id: 'document', subject } })` (keeps `from`); world `read` interactables can open a sheet with `openOverlay(overlay, 'document', id)` and should `addLetter(id)` so it is filed. (4) The reader sits at z-index 5 before Subtitles in App's DOM, so subtitles stay on top while reading. (5) Local E2E for this worktree ran through a throwaway config on port 4179 (playwright.config.ts reuses any server on 4173 locally, so a parallel tree's preview could be tested instead).
