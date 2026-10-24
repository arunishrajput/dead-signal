# ADR-0004: Procedural + CC0 asset strategy, optimized assets committed, no LFS
- **Status:** Accepted (owner decision, planning session). The audio container is decided in P9.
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
