# ADR-0004: Procedural + CC0 asset strategy, optimized assets committed, no LFS
- **Status:** Accepted (owner decision, planning session). Amended in P9.9a: the audio container is **Opus in WebM** (below).
- **Date:** 2026-10-24 · **Phase:** planning

## Context
There are no artists. Claude Code must produce or source every model, texture and sound. Licensing must be clean (the game may be shared publicly). Repo size must stay manageable on GitHub (private repo, no paid storage), and the browser download must stay small.

## Decision
- **Origins:** (1) procedural in code (TSL materials, generated geometry, AudioWorklet synthesis); (2) self-generated via scripts (optional headless Blender); (3) third-party under **CC0** (Poly Haven, ambientCG, Kenney, Quaternius) or compatible licenses (OFL fonts, CC-BY with credit, the documented Sonniss and Mixamo exceptions). Details in ASSETS.md.
- **Pipeline:** `assets/manifest.json`, then `pnpm assets:fetch` into `assets-src/` (gitignored), then `pnpm assets:build` into optimized `public/assets/` (committed), with a typed registry and `credits.json`.
- **Formats:** KTX2 (ETC1S/UASTC) textures, meshopt glb, compressed audio (container chosen in P9 after cross-browser testing).
- **No git-lfs.** Budgets keep files small: ≤ 400 MB total, no file over 50 MB.

## Consequences
- ✅ Reproducible, auditable, legally clean assets; an in-game credits screen generated automatically.
- ✅ A small, fast-loading game.
- ⚠️ Visual fidelity relies on lighting, fog, post and material layering rather than bespoke hero assets. Creatures are the riskiest (mitigated by CC0 rigs, procedural animation, and darkness).
- ⚠️ Some sources need manual downloads by the owner (MANUAL_SETUP).

## Alternatives considered
- **Fully procedural:** zero licensing work but noticeably lower fidelity, especially for creatures and props.
- **Owner-supplied or paid packs:** possible later as an add-on; it doesn't change the pipeline (just `source: manual`).
- **git-lfs:** adds bandwidth quotas and CI/deploy friction. Not needed within these budgets.

## Amendment (P9.9a, 2026-10-27): the audio container
- **Decision:** ship audio as **Opus in WebM** (`AUDIO_FORMAT = 'opus-webm'`). AAC in .m4a stays a build switch, unused.
- **Test** (`node scripts/audio/decode-check.ts`, encoding exactly as the asset build does, decoding with `decodeAudioData`): a 1.5 s mono SFX, a 4 s stereo ambience bed and a 0.25 s click, in both formats.
  - Playwright's **Chromium 156**: both formats decode; Opus/WebM lengths exact (1.500, 3.999, 0.249 s).
  - Playwright's **WebKit 27.2** (Safari's engine): both decode; Opus/WebM exact (1.500, 4.000, 0.250 s); AAC keeps the encoder's priming and padding (1.515, 4.011, 0.256 s), which would put a gap in every loop.
  - **Firefox**: Playwright's build doesn't launch here (profile creation fails, as in P8.8). Firefox has decoded Opus in WebM for many years; the owner confirms in real Firefox and Safari (MANUAL_SETUP M9.2).
  - Sizes: Opus 22 / 46 / 3.6 KB against AAC 19 / 66 / 4.3 KB (Opus wins on stereo beds, AAC slightly on mono SFX).
- **Why Opus:** sample-exact decoding everywhere tested (seamless loops for ambience), smaller stereo beds, one file per sound. The PRD's browser floor (Safari ≥ 26, Firefox ≥ 141, current Chromium) all decode WebM Opus.
- **Found on the way:** a sound under loudness gating's 400 ms blocks (every footstep) measured −inf and failed the build's two-pass `loudnorm`; such sounds are now measured looped and gained linearly to the target, capped at the true-peak limit (ASSETS §4).
