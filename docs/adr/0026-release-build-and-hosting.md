# ADR-0026: The release build: relative base, private sourcemaps, gated debug flags, content-hashed assets, direct upload to Cloudflare Pages
- **Status:** Accepted
- **Date:** 2026-12-11 · **Phase:** P19.1, P19.2
- **Refined:** P19.2 (the CSP's `'unsafe-eval'`, the 404 page, MIME and compression as measured)
- **Refines:** PRD §4 (hosting), §6.2 (loading), §6.6 (privacy and security); ARCHITECTURE §18 (assets at runtime), §19 (debug); CLAUDE.md (URL flags)

## Context
Phase 19 ships the game as static files. Until now `pnpm build` was only ever served by `vite preview` at `/`, and four things weren't decided:
- **Where it's served.** Cloudflare Pages serves a site at its root (`<project>.pages.dev`), but a custom domain's subpath, GitHub Pages (`/<repo>/`) or an itch.io page would put it under a path. Every URL the game makes already goes through `import.meta.env.BASE_URL` (the asset registry, credits, the reader's fonts) or `new URL(…, import.meta.url)` (workers, the audio worklet, the Basis transcoder).
- **Sourcemaps.** The build had none. A player's fatal screen shows a minified stack with the version (`<version>+<commit>`); without maps nobody can read it. Served maps would publish the source of a private repository.
- **Debug flags.** The hook (`window.__DS__`) and the panel already exist in a production build only with `?debug` (P1.8). The URL flags that jump the story or change the world (`?spawn`, `?time`, `?level`, `?weather`, `?seed`, `?nocreatures`) still worked for anyone.
- **Caching.** Vite's own chunks carry content hashes; the ~460 files under `public/assets/` (KTX2, GLB, Opus, woff2) don't. Served with a long cache, an update would mix new code with old models; served with revalidation, every warm start sends a conditional request per file (~250 before play).

## Decision
- **Relative base (`base: './'`).** One build runs at a site root or under any path. Verified by serving the same `dist/` at `/dead-signal/` and playing it (every request under the path, workers, worklet and transcoder resolved, P19.1).
- **Sourcemaps hidden and kept out of the deploy.** A production `vite build` writes `hidden` maps (no `sourceMappingURL` in the code), and the `ds:release-sourcemaps` plugin (`scripts/build/release-sourcemaps.ts`) moves them to `dist-sourcemaps/` (gitignored, ~21 MB). A release attaches them to its (private) GitHub release, so a stack from the fatal screen can be decoded for the version it names. `--mode test` and dev builds have none.
- **Debug-only flags need `?debug` in a release build.** `parseFlags(search, { release })` drops `DEBUG_ONLY_FLAGS` with a `[flags]` warning unless `?debug` is on; `?renderer` and `?quality` stay open to players (troubleshooting). Dev and `--mode test` builds keep every flag (the e2e specs and the perf tools use them).
- **`pnpm build:inspect`** checks a release build before it ships: no maps served, relative URLs in `index.html`, leva and stats-gl only in chunks nothing imports statically (so only `?debug`'s dynamic `import()` loads them), the initial JS within PRD §6.2 (0.22 MB gzipped of 1.2 at P19.1), Cloudflare's file limits (25 MiB a file, 20,000 files), the version stamp, and no value from `.env.local` anywhere in the output.
- **Content-hashed asset URLs (P19.1b).** The asset build appends each file's content hash to its URL in the generated registry (`assets/models/…/x.glb?v=<hash>`), so everything under `assets/` can be cached as immutable: a changed file gets a new URL, an unchanged one is never re-requested. `index.html`, `credits.json` and the service worker (P19.4) revalidate.
- **Hosting: Cloudflare Pages by direct upload (P19.2).** We build and inspect locally and upload `dist/` with `wrangler pages deploy` (`pnpm site:deploy`, `scripts/release/site.ts`), using a token limited to "Cloudflare Pages: Edit" in `.env.local` (MANUAL_SETUP M19.1). The production branch is `main` and needs a clean working tree; `--preview <name>` makes a preview deploy with its own URL. Wrangler runs with its telemetry off and told not to load `.env*` itself (`pages dev` would otherwise bind every value in `.env.local`).
- **Headers (`public/_headers`):** `assets/*` is `public, max-age=31536000, immutable`; everything else keeps Pages' default (`max-age=0, must-revalidate` with an ETag: `index.html`, `credits.json`). Rules that match one request add up and a repeated header is comma-joined, so only one rule sets Cache-Control (a unit test holds it). Every path gets a **Content-Security-Policy** (only our own origin for every kind of resource; `blob:` for the transcoder's workers and the textures inside GLBs; `'unsafe-inline'` styles for `index.html`, the reader's `@font-face` and the `?debug` panel), `nosniff`, `Referrer-Policy: no-referrer` and a Permissions-Policy. **`'unsafe-eval'` stays in `script-src`:** three's Basis transcoder (Emscripten embind) calls `new Function` in its workers, and without it no KTX2 texture decodes (found under `pnpm site:dev`). `vite preview` sends the same `/*` headers, so the e2e suite and the perf tools run under the policy.
- **MIME and compression:** Pages already serves `model/gltf-binary`, `image/ktx2`, `application/wasm`, `video/webm` and `font/woff2` (checked under `wrangler pages dev`), so `_headers` sets no types. The edge compresses JS, CSS, JSON and wasm; it leaves GLB, KTX2, Opus and woff2 alone, which costs little: gzip would save 11% of the GLBs (1.3 of 11.8 MB) and nothing on the rest (they're compressed already).
- **`404.html`:** without one, Pages treats the site as a single-page app and answers every unknown path with `index.html` and a 200, so a missing asset would decode a web page. A small "no signal" page turns that into a real 404.

## Consequences
- ✅ The deployed build is exactly the one inspected and tested here; nothing builds on a remote machine with a different Node or pnpm.
- ✅ A player can't stumble into a debug spawn through a shared link; we still can with `?debug`.
- ✅ Warm starts and updates cost only what changed.
- ⚠️ `wrangler` is a dev dependency and deploys need the owner's token on this Mac; GitHub pushes don't deploy (deliberately: a phase's in-progress commits never go live).
- ⚠️ A new asset build rewrites every URL whose file changed (the registry diff grows by those lines).
- ⚠️ Stacks from workers and the worklet are mapped too, but Opus/KTX2 decode errors carry no stack: the log tail on the fatal screen is what explains those.

## Alternatives considered
- **An absolute base set per host (`DS_BASE`):** one build per host and a way to get it wrong; the relative base needs nothing.
- **No sourcemaps (rebuild the tagged commit to decode):** relies on byte-identical rebuilds; keeping the maps costs nothing at runtime.
- **Revalidating unhashed assets:** correct but ~250 round trips on every warm start, and the service worker would still need hashes to know what changed.
- **Hashed file names for assets:** churns the committed `public/assets/` tree on every rebuild and breaks the stable layout ASSETS §6 documents; a query string gives the same cache key for free.
- **Cloudflare's Git integration (build on push):** previews for free, but it builds on Cloudflare's image (Node 26, pnpm 11 and TypeScript 7 there unverified) and deploys every push to `main`, mid-phase work included.
