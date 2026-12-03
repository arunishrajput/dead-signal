---
id: PNN-Tk-short-slug
task: PN.k
status: pending      # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"          # parallel mode: the worktree branch, filled in by the orchestrator once known
created: YYYY-MM-DD
---

# Brief: <one-line title>

## Goal
<What must exist when this is done, in 2–4 sentences. Say why it matters for the game.>

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §<n> <section name>
- `<existing source files the worker must understand>`

## Files owned (ONLY these may be created or modified)
- `src/...`
- `src/.../*.test.ts`
- New asset ids, if any: a prefix or list this brief alone may add to `assets/manifest.json` (parallel briefs reserve disjoint ones: P17's two workers both made `mdl/chair-wood-01`).

## Interfaces / contracts to honor
<Types, function signatures, events, store shapes this work must use or expose. Paste exact TypeScript where possible.>

## Steps
- [ ] s1. <small, verifiable step>
- [ ] s2. <…>
- [ ] s3. Write or extend unit tests; run them.
- [ ] s4. Runtime check (if visual): `pnpm dev`, then a Playwright MCP screenshot at `<url with flags>` on both `?renderer=webgpu` and `?renderer=webgl`.

## Acceptance criteria
- [ ] <observable outcome 1>
- [ ] `pnpm typecheck` and `pnpm lint` are clean for owned files; `pnpm test -- <pattern>` passes
- [ ] No console errors at runtime

## Verification commands
```bash
pnpm typecheck
pnpm test -- <pattern>
```

## Out of scope
<Things the worker must NOT do, even if tempting.>

## Blockers
_(none)_

## Resume Log
- YYYY-MM-DDTHH:MM created by orchestrator
