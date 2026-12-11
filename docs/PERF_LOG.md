# Performance log

What was measured, how, and what changed because of it (ARCHITECTURE §20). Newest first. Budgets are PRD §6.1's; "Dev" is the owner's M4 Pro, "Target" an M1/M2-class GPU (untested so far).

## How we measure
- **The perf route** (`pnpm test:perf`, `tests/e2e/perf-route.spec.ts`, local only): new-headless Chromium at 1920×1080, DPR 1, one test at a time. It records the start of play, then flies the player at 15 m/s along the highway from the dhaba junction, across the bazaar and up the ridge service road, stopping to turn full circles at the junction, the deodar grove and the meadow, and checks every frame against the tier's budgets: paired-frame p95 ≤ 18 ms, no frame over 50 ms (a hitch), JS systems p95 ≤ 4 ms, streaming ≤ 1.5 ms (cap 2), draw calls and triangles. `PERF_TIERS=low,medium,high,ultra` (High by default), `PERF_WEATHER=storm` (22:00 in that weather), `PERF_LEVEL=slice` (the vertical slice's conditions, P8.7), `PERF_UNCAPPED=1` (vsync and the frame-rate limit off, P8.7). Results: `test-results/perf.json`.
- **Under vsync a frame can't show headroom**: an easy frame and a hard one both take the refresh interval (16.7 ms at 60 Hz). The capped route says whether a tier holds 60 fps; `PERF_UNCAPPED=1` and `pnpm perf:post` say by how much.
- **Effect costs** (`pnpm perf:post`, `tests/perf/post-costs.ts`): the game with vsync off at 1920×1080, one held view (default: the dhaba junction, Night 3 22:30, rain, torch on), the mean frame time with every post effect on, then with each off; the difference is its cost. `--at x,z,yaw,pitch`, `--time`, `--weather`, `--features rain,particles` move the view and cost more than post. Run it against `pnpm dev` with nothing else drawing.
- **Not GPU timer queries** (P8.1): on Apple GPUs WebGPU sums each pass's begin-to-end timestamps, and Metal samples a pass's start before the pass it reads has finished; a chain of small post passes read 50 ms of "GPU" at a steady 100 fps. WebGL times one query at a time and lumps nested passes. `__DS__.gpuMs()` (stats-gl) is fine for one big pass, not for comparing post effects.
- **Load times** (`pnpm perf:load`, `tests/perf/load-times.ts`, P18.3): a production build, a fresh browser profile at 50 Mbps (cold), then the same profile again (warm); each loading step's time after New Game (User Timing marks `load:<step>`) and the five longest frames. **A fresh profile is not a first visit on a Mac:** macOS keeps a Metal shader cache per browser, shared across profiles (Playwright's: `$(getconf DARWIN_USER_CACHE_DIR)com.google.chrome.for.testing.helper/com.apple.metal*`), so "cold" here is Chrome-cold, OS-warm. For a true first visit, move those folders aside for the run and put them back after (the e2e suite leans on that cache).
- **Hitches** in `?debug`: `__DS__.hitches()` and the `[debug] hitch …` warnings name the phase, the slowest systems and the shaders compiled that frame (P8.5). Which shaders: diff `__DS__.renderer().programs` before and after (P16.8; a material compiling per instance shows as many `#<length>` entries under one name).
- **Trains of long frames with 0 ms blocking: run the control before blaming the game or the machine** (`pnpm perf:control`, `tests/e2e/frame-control.spec.ts`, P18.8): a blank page draws one full-screen WebGPU shader every frame at about the game's GPU load (`CONTROL_LOAD=230` ≈ 45% of the M4 Pro at 60 fps; 0 draws nothing) for 168 s, three runs, and lists every train of frames over 50 ms (`test-results/frame-control.json`). Trains there are the machine's or the browser's. On Dev they come and go with the machine's state over hours, so an A/B between two builds needs several runs each, interleaved, and the control beside them.

## 2026-12-11 · Phase 19 close (the release), Dev (M4 Pro), Chrome 1920×1080
**The perf route at the close** (`pnpm test:perf`: High, the route's own conditions, the story's dusk in drizzle) at daf4b52. Phase 19 changed no rendering, streaming or per-frame code (the release build, the offline worker, the credits' text), so this checks for drift against P18.8.

| Run | Paired p95 | Max frame | Frames > 50 ms | Systems p95 | Streaming p95 · max | Draws p99 · max (where) / budget | Triangles max |
|---|---|---|---|---|---|---|---|
| WebGL High | 16.7 ms | 33.3 | 0 | 1.1 ms | 0.1 · 1.3 ms | 265 · **332** (highway past the dhaba, 27.9 s) / 300 | 1.40 M |
| WebGPU High | 16.7 ms | 16.8 | 0 | 1.1 ms | 0.1 · **2.1 ms** | 269 · 334 (the same frame) / 400 | 1.49 M |

- **60 fps all the way on both renderers, 0 hitches, and no slow-frame trains this time** (P18.8's machine trains didn't come in either 265 s run).
- **The spec failed on two known margins, as at P18.8:** WebGL High's single worst frame on the highway past the dhaba (332; P18.8 311, Phase 17 340; p99 265 against P18.8's 264), the structural overage ADR-0025 accepts for 1.0; and one WebGPU streaming frame at 2.1 ms against the 2 ms cap (p95 0.1 ms; P18.8 read 1.5–2.5 ms max across runs). Neither moved with Phase 19.
- **Deployed:** `test:deployed` against production, full (21 passed, 1 skipped, 12.0 min: the story skeleton to every ending on both renderers), and smoke, boot, title, offline against https://dead-signal-v1.pages.dev (19 passed, 1 skipped). Load times as P19.4 (the worker registers only after play begins).

## 2026-12-11 · P19.4 (the offline cache and load times), Dev (M4 Pro), Chrome 1920×1080
- **`pnpm perf:load` with the service worker in the build:** cold 8.6 s (WebGPU) / 8.7 s (WebGL) to Click to begin, warm 3.8 / 4.3 s, title 0.2 / 0.1 s, 39.9 MB before play, 0 errors: P18.3's 8.4 / 8.6 and 3.8 / 4.2 within run-to-run noise. The worker registers only once play has begun, so a first visit loads without it.
- **Don't measure with a worker controlling the page:** a first try registered it at startup and read cold 3.3 s with 40 MB moved, faster than 50 Mbps allows. Playwright's throttling covers the page's requests, not the worker's own fetches, so a controlled page's loads go unthrottled. `perf:load` never reaches play (it stops at Click to begin), so its profiles never register the worker.

## 2026-12-11 · P18.8 (the close: the route, the slow-frame trains), Dev (M4 Pro), Chrome 1920×1080
**The perf route at the close** (`PERF_TIERS=low,high pnpm test:perf`, then `PERF_WEATHER=storm`), at 7bcb9fb, the last rendering change (e60f17e after it only counts the cascades' switches for the debug state). "Clear" is the route's own conditions: the story's dusk, drizzle.

| Run | Paired p95 | Max frame | Frames > 50 ms | Systems p95 | Streaming max | Draws p99 · max (where) / budget |
|---|---|---|---|---|---|---|
| WebGL Low, storm | 16.7 ms | 33.3 | 0 | 1.0 ms | 2.0 ms | 108 · 114 (bus stand) / 120 |
| WebGL High, storm | 16.7 ms | 100 | 27 (trains) | 1.1 ms | 1.9 ms | 246 · 297 (highway past the dhaba) / 300 |
| WebGPU Low, storm | 16.7 ms | 16.8 | 0 | 1.0 ms | **2.5 ms** | 108 · 115 (bus stand) / 150 |
| WebGPU High, storm | 16.7 ms | 33.3 | 0 | 1.1 ms | 1.6 ms | 258 · 299 (highway past the dhaba) / 400 |
| WebGL Low, clear | 16.7 ms | 100.1 | 66 (trains) | 1.1 ms | **2.5 ms** | 118 · 123 (dhaba junction) / 120 |
| WebGL High, clear | 16.7 ms | 100.1 | 72 (trains) | 1.0 ms | 1.7 ms | 264 · 311 (highway past the dhaba) / 300 |
| WebGPU Low, clear | 16.7 ms | 33.4 | 0 | 1.0 ms | 1.8 ms | 119 · 126 (bus stand) / 150 |
| WebGPU High, clear | 16.7 ms | 100.1 | 26 (trains) | 1.1 ms | 1.5 ms | 269 · 334 (highway past the dhaba) / 400 |

- **Every long frame was a train** (below): 0 ms blocking, our script 5–13 ms, no compile. Outside them every run holds 60 fps (paired p95 16.7 ms).
- **Draws:** WebGPU within budget everywhere. WebGL's overs are the ones ADR-0025 accepts for 1.0: Low 123 at the junction; High's maximum is one frame on the highway past the dhaba at 27.9 s in every run (the route's slow turn there, the dhaba's hall and the junction behind; the route now records where its worst frame was, `drawMax` in perf.json: the every-sixth-frame samples missed it). Phase 17's build drew 340 there (p99 302), now 297–311 (p99 246–264).
- **Streaming's 2 ms cap:** one frame at 2.5 ms on WebGPU Low (storm) and WebGL Low (clear), p95 0.1 ms; intermittent (the same runs elsewhere read 1.7–2.1 ms). A known margin, as P17's 2.3–2.5 ms before its fix.
- **Fixed during the close:** a storm night's first lightning compiled the cascades' shadow pipelines mid-play (WebGL Low, one 201 ms frame 12 s in: the loading screen's compile had built them, but a dim night emptied them before their first real draw). The key light keeps them full until the game is warm plus `keyShadowWarmFrames`; the first strike's worst frame now 13.4 ms (WebGL), 12.7 ms (WebGPU). And a flash holds them full `keyShadowHoldS` (1.5 s) past its last bright frame: forced strikes in a held view had set off trains in 3 of 4 runs on WebGPU (each stroke's flicker switched the cascades between nothing and everything), 0 of 16 after.

**The trains of 60–100 ms frames are the machine's, not the game's.** They come 7–28 frames at a time, at whole multiples of the refresh interval, often in pairs about 30 s apart (in the route: 37 → 68 s, 112 → 142 s, 180 → 210 s), on both renderers. A turn-in-place probe (the highway past the dhaba, 19:20, drizzle, High, 14 s a turn), on the test build with temporary per-frame hooks, logged every frame beside the shadowed lamps' redraws, three's render pipeline count, a 5 ms `setTimeout` chain, every process's GPU time (`ioreg`, AGXDeviceUserClient `AppUsage`), the Metal compiler's and the browser's GPU process's CPU time (`ps`) and the paging counters (`vm_stat`), 4 Hz each. Through every train:
- **nothing of ours changed:** no lamp shadow redrew, the cascades didn't switch (off all run: the moon below the dim threshold), three built no pipeline (179 throughout), the scene's draws as before;
- **the page's main thread was free:** the timer chain fired on time (lateness 1–7 ms) while frames waited 66–100 ms;
- **nothing else was busy:** the GPU's time per sample fell from ~50% to ~15%, the browser's GPU process's CPU from ~0.10 s to ~0.02 s a quarter-second, the Metal compiler stayed idle, nothing swapped in or decompressed;
- **a headed window shows them too** (120 Hz: trains of 58–92 ms frames; one 168 s run had 8);
- **a page with no game does it too:** `pnpm perf:control` at the game's GPU load had trains in 2 of 3 runs (5 trains of 8–16 frames at 66–100 ms); a bare `requestAnimationFrame` loop and a cleared WebGPU canvas had none in one run each.

So **P18.8's first attribution was wrong**: an A/B against the Phase 17 build (clean in 9 runs) and a bisect to 81bc04f (P18.1b) caught the trains' rate drifting over the evening, not a regression. Phase 17's own close had the same trains (11–80 a run with `mediaanalysisd` busy, 0–9 after), and its Kaal Ghat check in a headed browser had one. P18.1c's "outside the page" was right; "holds the GPU" wasn't: the GPU sits mostly idle through them. Where they come from (macOS's GPU power management, the browser's frame scheduling, other processes) wasn't pinned down. Players on other machines aren't expected to see them; they keep the route's hitch counts noisy on Dev.

## 2026-12-10 · P18.4 (the browser matrix), Dev (M4 Pro), macOS
**The owner (M18.1):** the full game in real Chrome, Edge, Safari and Firefox (`pnpm build && pnpm preview`, `?debug`; New Game, two minutes of the Prologue with the torch, Settings → Frame rate, Quit to title, Continue): "Everything worked fine and as expected, there's nothing to be worried about." Per-browser load times, renderers and fps weren't itemized.
**`pnpm perf:browsers`** (the test-mode build, 1280×720, `auto` renderer): WebKit 27.2 (Safari's engine) picks **WebGPU at High**: the greybox 60 fps (26 draws), the slice 54 fps (250 draws), 0 console errors, the slice drawn correctly (rain, the barricade, the jeep); Chromium 156: WebGPU High, 57 / 60 fps, 0 errors; Playwright's Firefox still won't launch headless here ("You are running in headless mode"), as at P8.8. The table is in PRD §4.

## 2026-12-10 · P18.1c (WebGL's stalls), Dev (M4 Pro), Chrome 1920×1080
Scripted on the test-mode build (`__DS__`), long-animation-frame entries plus the `?debug` hitch log (phases, programs compiled, draws) and the scene's state sampled every 250 ms:

- **Ending C's memorial** (`skipTo('n5', 'late')`, `ending.reach('c')`, the 54 s sequence, High): WebGL 51, 9 and 0 frames over 50 ms in three runs, WebGPU 27 in one, at different moments each time (the ending's start, the weather's clearing, the fade), every one with 0 ms blocking, ~5 ms of script, no new programs and the usual draws (162–169). **Not the ending's cost:** a held view with nothing scripted (the dhaba, 22:00, storm or clear, 60–90 s) shows the same thing, trains of 7–28 frames at ~100 ms every 20–60 s, on both renderers and on the build from before P18.3 alike (baseline 35 and 58 a run, current 47 and 0), with the draws, GPU memory, sequences, voices and lightning unchanged through them. Something outside the page makes them (WindowServer at ~50% CPU that day; P18.8: a page with no game has them too, and the GPU sits mostly idle through them, so it isn't holding the GPU). P17's "WebGPU clean, WebGL bursts" was one run each.
- **The Director's out-of-sight Chudail spawn** (P14: 230–250 ms on WebGL): not reproduced. Two Director spawns (`director.force('peak')` at the bazaar) and four debug spawns 25 m off in each compass direction, WebGL High: no frame over 50 ms from 1.5 s before to 6 s after. Her warm-up stand-in and shared materials (P14) and the warm-up's own fixes (P18.3) cover it.
- **Shadow variants first used mid-play** (P6.8/P8.5, a far cascade on WebGPU Ultra): the perf route at Ultra over the whole valley found no isolated long frame and none with blocking time or a compile; all its long frames (WebGL 105, WebGPU 72) were the trains above, so both runs failed the route's hitch budget on the environment, not the game (paired p95 16.7 ms on both outside the trains). The route is rerun on a quiet machine at the close (P18.8).

## 2026-12-10 · P18.3 (load times, the compile), Dev (M4 Pro), Chrome 1920×1080
Two causes, found with a CPU profile of a warm WebGL load (an unminified build) and three's `debug.onNodeBuilderCreated`:

1. **`compileAsync` linked one program at a time.** three r186 walks the scene object by object and awaits each object's pipeline before the next; on WebGL a program still linking is polled once an animation frame. `compileInParallel` gives the whole walk one promise list and awaits it at the end, so the links overlap.
2. **The scene pass compiled under the wrong render context.** three keys a render context by call depth and every material build by its context; `compileAsync` uses depth 0, but the scene pass draws nested in the post graph (depth 2 at High). So 90 of the first frame's 197 builds were materials compiled moments before, built again synchronously (1.3 s of JS on WebGL), and their bindings' set-up waited on the GPU process (`getUniformBlockIndex`: 1.9 s). `pinSceneContext` gives the pass's own target one depth for compile and draw. The rest of those 197 are what no compile reaches (53 shadow-pass materials, post quads): they link in parallel in the warm frames.

| Playable (Click to begin) | Cold (fresh profile) | Warm | First visit (Metal cold too) |
|---|---|---|---|
| PRD §6.2 | ≤ 15 s | ≤ 6 s | |
| WebGPU, before | 11.3 s | 5.9 s | |
| WebGPU, after the parallel compile only | 9.6–9.7 s | 5.1 s | |
| WebGPU, after | 8.4 s | 3.8 s | 15.5 s |
| WebGL, after the parallel compile only | 11.7–13.2 s | 7.0–8.3 s | |
| WebGL, before (today's run of the same build) | 26.4 s | 11.8–14.3 s | 41.4 s |
| WebGL, after | 8.6 s | 4.2–4.4 s | 34.8 s |

Title 0.2 s (1.5 s on a first visit) on both. Steps after New Game, WebGL warm: code 0.1 s, renderer 0.4, world 1.9, shaders 3.9, the warm frames' pipelines 4.1, first frame 4.2 (before: shaders 3.8, first frame 7.9, with frames of 1.7 s and 0.8 s). **The start of play:** the 10 s after Click to begin had a 1.9–2.0 s frame on WebGL in every baseline run; after, nothing over 106 ms in six runs (WebGPU alike before and after: ≤ 150 ms, under a load average of 7–10).

**A first visit on a Mac, WebGL: one 21 s frame.** ANGLE's Metal backend builds a program's pipeline state when it is first drawn, after the link `KHR_parallel_shader_compile` covers, and with an empty Metal cache every one compiles in the GPU process: the first warm frame holds ~21 s (the baseline paid the same inside its slower compile: 41.4 s in all). WebGPU builds them asynchronously (`createRenderPipelineAsync`): no frame over 190 ms, 15.5 s in all, of which ~6 s is the 38 MB download at 50 Mbps. The loading bar now has a compositor-driven sweep, so that frame doesn't read as a hang. WebGL is the fallback (Chrome, Edge and Safari take WebGPU); Windows' ANGLE (D3D11) is untested here.

## 2026-12-04 · P18.2 (the memory soak) and P18.3 (load times), Dev (M4 Pro), Chrome 1920×1080
**The soak** (`pnpm test:soak`, `tests/e2e/soak.spec.ts`, WebGL, High, 30 minutes): laps at 15 m/s out the highway, the ridge road, the ghat road and the haveli drive and back (8.6 km a lap), the night held (22:00, storm, the clock stopped, no Director); at each lap's start, still and after a forced GC:

| Lap start | Heap | GPU memory (textures) | Geometries | Textures | Programs | Scene objects | Colliders |
|---|---|---|---|---|---|---|---|
| 0 (at load) | 184.0 MiB | 366.0 (336.3) | 208 | 102 | 407 | 403 | 865 |
| 1 (the baseline) | 210.8 | 430.7 (383.3) | 654 | 102 | 405 | 776 | 2,818 |
| 2 | 211.3 | 430.7 | 654 | 102 | 405 | 776 | 2,819 |
| 3 | 211.7 | 430.7 | 654 | 102 | 405 | 774 | 2,819 |
| 4 | 213.5 (+1.3%) | 430.7 | 654 | 102 | 405 | 776 | 2,819 |

Lap 0 is before the route's POIs had built (a built POI stays built for the session, by design). After the terrain chunks' leak was fixed (P18.6: an unloaded chunk's mesh is disposed, so three lets its render objects go), nothing grows lap to lap; PRD §6.3's ±10% holds with room.

**Load times** (`pnpm perf:load`, `tests/perf/load-times.ts`: a fresh profile at 50 Mbps, then warm; production build, High, 1920×1080):

| | Title | Playable, cold | Playable, warm |
|---|---|---|---|
| PRD §6.2 | ≤ 5 s | ≤ 15 s | ≤ 6 s |
| WebGPU | 0.2 s | 11.3 s | 5.9 s |
| WebGL, before the parallel warm-up | 0.2 s | 33.6 s | 41 s |
| WebGL, after | 0.2 s | 24 s | 13 s |

Initial JS 245 KB gzip (the title; the game chunk 928 KB and Rapier 842 KB load on New Game); 38 MB transferred before Click to begin (≤ 60 MB). The warm-up now hands three's pipeline cache a promise sink during the warm frames, so what they first meet (the shadow passes' depth variants, the post quads) links in parallel (`KHR_parallel_shader_compile`; WebGPU `createRenderPipelineAsync`) instead of one blocking link at a time. WebGL still misses 15 / 6 s: three r186's `compileAsync`, which the warm-up runs first, awaits one pipeline at a time.

## 2026-12-04 · P18.1 (the POI sweep, the draw levers), Dev (M4 Pro), Chrome 1920×1080
**The POI sweep** (`pnpm perf:pois`, `tests/e2e/perf-pois.spec.ts`): the game at 22:00 with every story lamp lit and no Director, teleported to each POI's layout marker and up to 7 of its built markers (86 views), a recorded 360° turn at each after a warm-up turn at a POI's first view; per view the paired p95, max, hitches, systems p95, draws, triangles, three's GPU memory (`__DS__.memory()`) and the heap. `__DS__.drawCensus(frames)` names every draw by pass, object and material. Teleports under-read the route's flown draws by a few (P10.8); the route stays the authority for traversal.

| Run | WebGL Low | WebGL Medium | WebGL High | WebGL Ultra | WebGPU Low | Medium | High | Ultra |
|---|---|---|---|---|---|---|---|---|
| Baseline, storm (before) | 27 over, max 154 / 120 | 22 over, 238 / 200 | 15 over, 330 / 300 | no Click to begin in 60 s | 2 over, 155 / 150 | 240 / 250 | 335 / 400 | 398 / 600 |
| After, clear (the worst case now) | 15 over, 147 | 12 over, 229 | 1 over, 305 | 0 over, 364 / 450 | 0 over, 148 | 231 | 310 | 367 |

- **Memory, triangles and textures are within budget everywhere:** textures 186 / 287 / 383 / 816 MiB by tier (budgets 256 / 512 / 768 / 1200), triangles ≤ 2.26 M (Ultra), the heap ≤ 363 MiB.
- **The levers** (measured with the census, WebGL): **shadowed lamps don't redraw their maps every frame** (only when placed, when what casts near them changes, or while a creature or a swinging door is in reach: the dhaba hall on High, clear, 290 → 234; a Chudail beside a lamp redraws both, none once she's gone; `LightManager.addMover/invalidate`); **the key light's cascades skip nights too dim for a shadow to show** (< 0.04: rain 0.035, storm 0.021 at 22:00; every caster off changed no pixel by more than 8/255; the Talkies on Low in a storm 147 → 126; lightning's burst still casts); door leaves cast within the sun's reach + 10 m by their own distance; particles draw in one pass; the Chudail's body and drape are one mesh and one material.
- **What's left on WebGL is structural** (the census at the Talkies, Low: terrain 20–24 chunk draws, roads 11–14 per kind and chunk, each building up to 8 kit-material and 7 prop-material draws per pass): accepted for 1.0 by the owner, ADR-0025, the fix in the post-1.0 backlog. The render phase measured 1.3 ms at 78 draws and 1.8 ms (p95 2.2) at 142 (dev build, ~8 µs a draw); Target (M1-class, no machine to measure: the owner) estimated ~1.5× that.
- **Frame times** in the sweep were noisy: the baseline ran beside the two reviewers' test runs, the after-sweep beside `pnpm check`; the views over 18 ms are rechecked on an idle machine (P18.8).
- **WebGL Ultra loads again** on a fresh profile (the baseline's Click to begin missed 60 s): the warm-up now compiles what the first frames meet in parallel (P18.3).

## 2026-12-03 · Phase 17 (Nights 3–5, endings), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 in a **storm** at Low and High, both renderers (`PERF_TIERS=low,high PERF_WEATHER=storm pnpm test:perf`), three times: at 2777a0a with macOS's `mediaanalysisd` at ~170 % CPU, again at 9f7b4c5 once it had stopped, then WebGPU Low after the streaming fix (ff81aa5). With nothing of ours running the GPU still sampled 55–65 % busy now and then (`ioreg` Device Utilization). Phase 17's places (the haveli, the baoli, Kaal Ghat, the iron bridge, the relay station, the staff quarters) are off the route but for the relay station and its quarters, built as the route climbs to the relay meadow.

| Run | Paired p95 | Max frame | Hitches | Systems p95 | Streaming max | Draw peak (where) / budget | P16 |
|---|---|---|---|---|---|---|---|
| WebGL Low, busy machine | 16.7 ms | 83.4 | 11 | 1.0 ms | 1.8 ms | 128 (bus stand), 128 (chowk) / 120 | 127, 126 |
| WebGL High, busy machine | 16.7 ms | 100.1 | 80 (+3 at the start) | 1.2 ms | 1.7 ms | 301 (highway past the dhaba), 300 (dhaba hall) / 300 | 301, 300 |
| WebGPU Low, busy machine | 16.7 ms | 83.4 | 34 | 1.0 ms | **2.5 ms** | 130 (bus stand) / 150 | 129 |
| WebGPU High, busy machine | 16.7 ms | 91.7 | 43 | 1.1 ms | 1.8 ms | 302 (dhaba hall) / 400 | 312 |
| WebGL Low | 16.7 ms | 75.0 | 9 | 1.1 ms | 2.3 ms | 128 (bus stand), 128 (chowk) / 120 | |
| WebGL High | 16.7 ms | 16.8 | 0 | 1.1 ms | 1.3 ms | 301 (highway past the dhaba); single-frame max 306 / 300 | |
| WebGPU Low | 16.7 ms | 16.8 | 0 | 1.0 ms | **2.4 ms** | 131 (bus stand) / 150 | |
| WebGPU High | 16.7 ms | 16.8 | **0, passed** | 1.1 ms | 1.8 ms | 307 (highway past the dhaba) / 400 | |
| WebGPU Low, after ff81aa5 | 16.7 ms | 74 | 2 (at 10 s) | 1.0 ms | 1.7 ms | 131 / 150 | |

- **Hitches are the GPU-side kind** (Known Issues P6.8/P8.5, P16): every long frame had 0 ms of blocking script and 5–8 ms of ours; they came in bursts at different points of the route in each run (70, 94, 220, 253 s) and fell from 11–80 a run to 0–9 once `mediaanalysisd` stopped. None is at a Phase 17 place.
- **Fixed: the relay station's build overran the streaming cap** (2 ms a frame): its slowest single step took 2.3–2.5 ms on WebGPU Low in both full runs, the props merge's last step (a full `computeBoundingSphere` pass over the biggest merged group, with its allocations). Merged props and kit slots now take the sphere round their bounding box (O(1), never smaller; `engine/render/bounds.ts`), and a kit slot's concatenation pauses every `finishVerticesPerStep` (6000) vertices. After: the station's slowest step 1.0 ms, streaming max 1.7 ms.
- **Draws are unchanged from P16** within the route's ±3: Phase 17 adds nothing in view on the route but the relay station at the meadow (258 on WebGL High, under the peaks). WebGL Low over 120 at the bus stand and the chowk, and WebGL High at 301 (a single frame at 306), are P16's carried P18.1 items.
- **Kaal Ghat with the pack and the fire** (P17.2's AC; the production build, `pnpm preview`, `?debug`, Night 4 22:00 in a storm, on the terrace facing the pack's treeline; the canvas 2268×1192 at DPR 1.5, more pixels than 1920×1080; vsync 120 Hz): the mashaal adds 3 draws (its lamp and flame), four Pishach in view 11–12 more. WebGL High 220 → 223 → 234 / 300, WebGPU High 224 → 227 → 238 / 400, WebGL Low 99 → 102 → 104 / 120; frame p95 9.1–9.9 ms throughout (8.3 ms mean at 120 Hz). Held 30 s with the pack circling at 5 m and fear 132–137 bpm: p95 9.4–9.7 ms, worst frame 25 ms. Fear alone (pinned 60, 100, 137, 160 bpm) changes nothing (p95 9.6–9.8 ms). One burst of ~96 ms frames (6 s, `programs +0`, 4–5 ms of script) after a measurement didn't come back when the scene was rebuilt and held for 30 s: GPU-side, as above.
- **WebGL's cold shader cache** (P16's item 12, grown): on a fresh origin the first frames behind the loading screen compiled 196 programs in one 42.7 s frame, and Click to begin came at 68 s, over PRD §6.2's 60 s; the next load (warm cache) began at once. For P18.3.

## 2026-11-18 · Phase 16 (Prologue, Nights 1–2), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 in a **storm** at Low and High, both renderers (`PERF_TIERS=low,high PERF_WEATHER=storm pnpm test:perf`), at cc0792c (before) and after the fixes (f40dd00 all four, ffa0611 WebGL again). **The machine was not idle:** two VS Code renderer processes kept the GPU 41% busy with nothing of ours running (`ioreg` Device Utilization), so GPU-side long frames (50–70 ms, under 5 ms of script, no compiles) showed on every run, both renderers; hitch counts below are not comparable with P15's.

| Run | Paired p95 | Hitches | Script-blocking frames | Systems p95 | Draw peak (where) / budget | P15 |
|---|---|---|---|---|---|---|
| WebGL Low, before | 16.7 ms | 20 | 999, 208, 166 ms | 1.6 ms | 127 (barricade; bus stand) / 120 | 116–118 |
| WebGL High, before | 16.7 ms | 59 | 834, 289 ms | 1.0 ms | 324 (barricade) / 300 | 295 |
| WebGPU Low, before | 16.7 ms | 12 | none | 1.1 ms | 130 (bus stand) / 150 | 117 |
| WebGPU High, before | 16.7 ms | 18 | none | 1.1 ms | 325 (barricade) / 400 | 298 |
| WebGL Low, after | 16.7 ms | 1 | none | 1.1 ms | 127 (bus stand), 126 (chowk), barricade 120 / 120 | |
| WebGL High, after | 16.7 ms | 6 | none | 1.1 ms | 301 (barricade), 300 (dhaba hall) / 300 | |
| WebGPU Low, after | 16.7 ms | 10 | none | 1.1 ms | 129 (bus stand) / 150 | |
| WebGPU High, after | 16.7 ms | 4 | none | 1.1 ms | 312 (barricade, before `castM`) / 400 | |

- **The stalls were first-use shader compiles on WebGL** (`?debug` hitch log: `render.post` 500–1000 ms with programs +1…+4): every coded item model (papers, keys, the new fuse wire) built its own node material from the same graph, and three compiled each instance as a program of its own (27 by the route's end). Phase 16 put four pickups in the bazaar, built in play, so its tea stall compiled four in one frame (1 s). One shared, ref-counted material now (`item-models.ts`): nothing compiles anywhere on the route, and the start compiles 247 programs, was 266. The relay mast's lattice (P16.3) was culled by distance before the warm-up drew it, so it compiled up on the ridge road (170 ms): it stays drawn until warm. Finding them: `__DS__.renderer().programs` (each fragment program as `<material>#<source length>`) diffed along a debug copy of the route.
- **Draws:** Phase 16's new places on the route are the barricade and the old road's shrine (the new game's start, by the route's "look back at the dhaba" stop) and the Talkies and post office (seen from the bus stand and the chowk). Fixes: pickups draw within 30 m (`BUILDINGS_TUNING.pickupDrawM`; a paper there is a few pixels), an unlit lamp's flames aren't drawn, a Deep Sthaan has one kit material fewer (concrete floor and plinth underside) and its marigolds are `paint` (no `jute` batch), and small POIs cast only within `castM` (Deep Sthaans 15 m: on High each shrine material was drawn six times, the view, three cascades, the torch's map, a lamp's). With lightning held, static views: WebGL Low barricade 126 → 121, High 311 → 300.
- **Left for P18.1:** WebGL Low 127 at the bus stand and 126 at the chowk (the Talkies' 4 door leaves and the post office's at 110–120 m, their decals and glow, the bazaar's door leaves casting at 70 m), WebGL High 301 at the barricade (the jeep, the barricades and the slip's library rocks in every pass), and P16.4's exchange doorway (123). Candidates: door leaves cast only within the sun's reach proper, per-tier decal distance, instanced pickups.
- **Static probes vary with history:** after long teleports, terrain and road chunks from earlier places are still held (the dhaba junction read 120 or 128 by the order of visits); compare views in one order, or fly the route.

## 2026-11-14 · Phase 15 (narrative systems), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 in a **storm** at Low and High, both renderers (`PERF_TIERS=low,high PERF_WEATHER=storm pnpm test:perf`, 19160b4), then WebGL Low twice more. The route crosses no broadcast (the Other Kalaghat stays at 0, the chapter Night 1). What P15 adds to every frame: the chapter manager (4 Hz), the objectives (4 Hz, only on change), the triggers (10 Hz), the sequence runner, the broadcaster and the riddler (idle: a few comparisons); in the shaders, the rain's fall direction (one uniform multiply) and the atmosphere's Other blend on the CPU (skipped at 0). No new passes or draws.

| Run | Paired p95 | Max frame | Hitches | Systems p95 | Draw peak (where) / budget | P14 |
|---|---|---|---|---|---|---|
| WebGL Low storm | 16.7 ms | 66.7 | **5** | 1.4 ms | 116 (dhaba junction 115) / 120 | 116–118 |
| WebGL High storm | 16.7 ms | 16.8 | 0 | 1.0 ms | 295 (dhaba hall) / 300 | 296 |
| WebGPU Low storm | 16.7 ms | 16.8 | 0 | 1.4 ms | 117 (dhaba junction 116) / 150 | 118 |
| WebGPU High storm | 16.7 ms | 16.8 | 0 | 1.1 ms | 298 (dhaba hall 297) / 400 | 301 |
| *rerun:* WebGL Low storm | 16.7 ms | 100.0 | **1** | 1.1 ms | 118 (dhaba junction 117) / 120 | |
| *rerun:* WebGL Low storm | 16.7 ms | 16.8 | 0 | 1.1 ms | 116 / 120 | |

- **Draws and frame times are unchanged from P14** (within ±3, the route's run-to-run spread).
- **WebGL Low's stalls are the known GPU-side kind** (Known Issues: P6.8/P8.5, P14): the first run's 5 were three short bursts of ~50 ms frames at 145–158 s, each with ~7 ms of script and no blocking time; the second run had one 100 ms frame at 97 s (no script blocking), elsewhere on the route; the third was clean. P14's close saw the same (one 100 ms frame, then a clean rerun). Nothing P15 adds draws more or compiles anything new along the route; P18's warm-up of every variant and a cold-cache run on purpose stay the plan.
- **The Other Kalaghat** (a broadcast) changes uniforms only: the atmosphere's colours, the fog's amounts, the rain's direction and the lens's tint; checked on screen on both renderers (P15.5's screenshots), not timed on the route (no broadcast there). P16's playtests should fly a broadcast for numbers.

## 2026-11-14 · Phase 14 (creature roster & Horror Director), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 in a **storm** at Low and High, both renderers (`PERF_TIERS=low,high PERF_WEATHER=storm pnpm test:perf`, c6e100d), then WebGL again after the water tank's fix (c74189e + the fix). The route spawns no creature (the Director starts locked in test builds). What P14 adds to every frame: fear (10 Hz), the Director (2 Hz, locked here), the scare player, the Nishi system, the Listeners (336 shades in two shader-instanced meshes, near and far, no shadows: **2 draws** wherever any is in view; their movement only during a broadcast), the Pishach's shared body set; at load, the creatures' and the scares' warm-ups. At the dhaba: P14.7's water tank and woodpile behind the back room.

| Run | Paired p95 | Max frame | Hitches | Systems p95 | Draw peak (where) / budget | P12 |
|---|---|---|---|---|---|---|
| WebGL Low storm | 16.7 ms | 33.3 | 0 | 1.1 ms | 117 (dhaba junction) / 120 | 113 |
| WebGL High storm | 16.7 ms | 50.0 | 0 | 1.0 ms | **300** (dhaba hall) / 300 | 293 |
| WebGPU Low storm | 16.7 ms | 16.8 | 0 | 1.0 ms | 118 (dhaba junction) / 150 | 114 |
| WebGPU High storm | 16.7 ms | 50.0 | 0 | 1.0 ms | 301 (dhaba hall) / 400 | 295–297 |
| *after the tank's fix:* WebGL Low storm | 16.7 ms | 100.1 | **1** | 1.1 ms | 116 (dhaba junction 115) / 120 | |
| *after the tank's fix:* WebGL High storm | 16.7 ms | 16.8 | 0 | 1.0 ms | **296** (dhaba hall 295) / 300 | |
| *rerun:* WebGL Low storm | 16.7 ms | 33.2 | 0 | 1.7 ms | 118 (dhaba junction 117) / 120 | |

- **The dhaba hall on WebGL High reached the budget exactly** (300/300): the Listeners +2 and the water tank +4. The tank was its own `plastic` slot in the shell (a draw in the main pass, the near cascades and the lamps' and torch's shadows); drawn as `paint` it joins the shell's existing slot (near-black either way at night): **296** after.
- **A Chudail in view adds 12 draws on WebGL High** (her skin and sari, 2 draws in each of 6 passes: main, the 2 near cascades, the torch, 2 lamps; she's already on the `detail` layer): standing in the dhaba hall in a storm that's **308/300**. On Low she adds 4 (main and the torch's shadow): at the junction's 115–117 that's 119–121/120, at the budget's edge; WebGPU has room (150 / 400). Not fixed here: one material for her (a mask between skin and drape) or the hall's 10 pickups as one batch (P18).
- A pack of 5 adds +5 main draws (+15 shadow) and no hitch (P14.4); the Listeners' stress test (836 in view) stayed at p95 6.9–8.0 ms on WebGL, 4.2–4.6 ms on WebGPU (P14.6).
- **Hitches:** none on the first four runs. The WebGL Low rerun had one 112 ms frame at 104 s with no blocking script (9 ms) and streaming idle: GPU-side, unattributed, with VS Code's renderer at ~146 % CPU and Google Drive at ~38 % at the time; the rerun on a quieter machine had none (max 33.2 ms). The junction's Low peak reads 115–117 across the three runs (the tank is out of its view; the Listeners are its +2): 3–5 draws of margin. In play, on WebGL only, a 230–250 ms frame came ~1 s after the Director's spawn of the Chudail out of sight (twice this phase; a long-animation-frame entry shows no script and no blocking; not on WebGPU; a debug spawn in view didn't do it): most likely a pipeline variant first drawn mid-play (ANGLE builds Metal pipelines at first draw), the P6.8/P8.5 issue (Known Issues).

## 2026-11-12 · Phase 13 (AI foundations: the Chudail), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 at High (schedule weather), both renderers (`pnpm test:perf`, commit fdbcac2). What P13 adds to the frame **with no creature in the world** (the route spawns none): the creature runtime's systems (`ai.view`, `ai.lod`, `ai.perception`, `ai.brain`, `ai.locomotion`: idle with no creature), the habits tracker (2 Hz), the footprints (0 instances: no draw), and the navmesh, which streams **only on demand** (a creature, the debug view, a test): nothing on the route. With a creature near: her body is 2 draws in the main pass (+2 per shadow map she's in: the torch, a shadowed lamp, each near sun cascade on Medium+), her prints 1 draw when any exist, the animator 0.09 ms, the navmesh's main-thread steps ≤ 0.5 ms a frame (rare single steps to 1.3–2.4 ms: Known Issues) and its worker 40–75 ms a tile.

| Run | Paired p95 | Max frame | Hitches | Systems p95 | Draw peak / budget | P12 (storm) |
|---|---|---|---|---|---|---|
| WebGL High | 16.7 ms | 16.8 | 0 | 1.0 ms | 285 / 300 | 293 storm |
| WebGPU High | 16.7 ms | 16.8 | 0 | 1.0 ms | 287 / 400 | 295–297 storm |

Within PRD §6.1; no hitch on either renderer (P12's isolated 50 ms frames on High didn't recur). The dhaba's storm margins are unchanged without a creature (P13 draws nothing there then); **a Chudail at the dhaba on WebGL Low adds 2 draws (4 in the torch's shadow), inside its 7-draw margin**; on High the sun's cascades add 2 each (Medium+): count her at P14 when the Director brings her there in a storm.

## 2026-11-09 · Phase 12 (game flow, saves and menus), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 in a **storm** at Low and High, both renderers (`PERF_TIERS=low,high PERF_WEATHER=storm pnpm test:perf`, commit 5a035a5 + the close's spec fixes). What P12 adds to the frame: two of the three Deep Sthaan shrines lie on the route (the highway's at d ≈ 546 m, the relay road's at d ≈ 2005 m; ~1.6k triangles, built in 3 slices of ≤ 0.8 ms), the save systems (nothing per frame), the settings subscription (nothing per frame). The menus are DOM over a paused world.

| Run | Paired p95 | Max frame | Hitches | Systems p95 | Draw peak (where) / budget | P11 |
|---|---|---|---|---|---|---|
| WebGL Low storm | 16.7 ms | 33.4 | 0 | 1.4 ms | 113 (dhaba junction) / 120; shrines 111 (relay road), 103 (highway) | 114 |
| WebGL High storm | 16.7 ms | 41.7 | 0 | 1.4 ms | 293 (dhaba hall) / 300 | 293 |
| WebGPU Low storm | 16.7 ms | 33.3 | 0 | 1.4 ms | 114 (dhaba junction) / 150 | 114 |
| WebGPU High storm | 16.7 ms | 50.0 | **2**, then 0 on rerun | 1.0 ms | 295–297 (dhaba hall) / 400 | 295 |

All within PRD §6.1 after the rerun. The dhaba's margins are unchanged (WebGL Low 7, High 7 draws); the shrines stay under the dhaba's peak. Isolated 50 ms frames on High (both renderers, no script time: GPU-side) fell at different moments in each run (WebGPU High: 146, 229, 257 s, then 154, 157, 189, 223 s). The machine wasn't idle (Google Drive ~38 % of a core), as in P10.8, so they read as noise and are not attributed to P12. The first use of a pipeline mid-play (Known Issues) remains the other suspect: watch them at P13's close.

## 2026-11-09 · Phase 11 (interaction and inventory), Dev (M4 Pro), Chrome 1920×1080
The perf route v4 (flown in, look-arounds) in a **storm** at the tightest tiers, Low and High, both renderers (`PERF_TIERS=low,high PERF_WEATHER=storm pnpm test:perf`, commit edd7dd4): what P11 adds to the frame is the focus ray and cone (one ray, two when picking by the cone), the radio, map and protections systems (cheap), and up to ~11 pickups and papers in the dhaba (one draw each, no shadow casting).

| Run | Paired p95 | Max frame | Hitches | Streaming max | Draw peak (where) / budget | P10.8 |
|---|---|---|---|---|---|---|
| WebGL Low storm | 16.8 ms | 16.8 | 0 | 1.5 ms | **114** (dhaba junction) / 120 | 111 |
| WebGL High storm | 16.7 ms | 16.8 | 0 | 1.1 ms | **293** (dhaba hall) / 300 | 291 |
| WebGPU Low storm | 16.7 ms | 16.8 | 0 | 1.4 ms | 114 (dhaba junction) / 150 | 108 |
| WebGPU High storm | 16.7 ms | 16.8 | 0 | 1.2 ms | 295 (dhaba hall) / 400 | 283 |

All within PRD §6.1; WebGL's margins in a storm are now **6** (Low) and **7** (High) draws. The first focus compiles nothing (the hint's pipeline is warmed at load: max frame 13.5 ms on the first focus); the pickups' materials are warmed with the POI (+6 programs at the start of play before that fix). The first examine compiles its scene once (~57 ms, under the paused overlay). The jhola's icons draw once after the warm-up with an analytic environment (PMREM there froze a frame by ~0.5 s on WebGPU).

## 2026-11-07 · P10.8 (the buildings' draw calls, the streaming cap), Dev (M4 Pro), Chrome 1920×1080
Phase 10's POIs took WebGL over PRD §6.1's draw-call budgets and WebGPU's streaming over its 2 ms cap (`P10-T8a-specs-perf`, route v3 at 68e63d6). Route **v4** (`tests/e2e/perf-route.spec.ts`) adds a slow (14 s) full turn, flown in, at the three peak spots: the dhaba's hall, the highway past the junction (the look back at the dhaba) and the deodar grove by the mandir; the budgets hold for any view a player can take, and a teleport under-reads by ~12 draws. The machine was not idle for the final sweep: macOS's XProtect scan (up to 120 % of a core), Notion (127 %) and Google Drive (30–40 %) ran at times.

### Before
| Backend | Tier | Route v3 draws / budget | Streaming max | Note |
|---|---|---|---|---|
| WebGL | Low | **131 / 120** | 1.9 | |
| WebGL | Medium | **209 / 200** (v4: **219**, the look back at the dhaba) | 1.6 | free look 217 at the highway spot |
| WebGL | High | **315 / 300** | 1.6 | the hall's buildings 140 draws, mostly cascades |
| WebGL | Ultra | 349 / 450 | 1.5 | |
| WebGPU | Low · Medium · High · Ultra | 132 · 211 · 317 · 351 | **3.7 · 2.6 · 2.3 · 2.2** | the mandir's build slice |

### The levers, each measured (WebGL, flown in, the peak of a 14 s turn at the hall / highway / grove)
| Lever | Low | Medium | High |
|---|---|---|---|
| Interiors out of the sun's cascades, exterior props in the near ones only, outside doors' leaves in the near ones (`RENDER_LAYERS.interior`, `detail`, `plug`) | 126→112 / 133→128 / 130→125 | 204→183 / 219→212 / 215→209 | 315→288 / 271→264 / 270→264 |
| One tree model per species on Medium (as Low) | | 183→175 / 212→184 / 209→181 | |
| No draw for rain, splashes or the river mist with nothing to draw | 112→108 / 128→122 / 125→119 | | |
| Larger near grass patches on a ring under 24 m (+5.9 MiB baked, every tier) | storm: 114→106 / 126→119 / 121→110 | | |
| A POI's shell doesn't cast beyond the sun's reach + 40 m | storm: highway 119→111 | | |
Not needed: roads merged per chunk. Found, not done (outside this brief's files): every transparent double-sided particle mesh (rain, splashes, motes, drips, mist) draws twice, back faces then front (three's `forceSinglePass`), up to ~6 draws in a storm.

### After: the perf route v4 at ba0a27f (`PERF_TIERS=low,medium,high,ultra`; storm: `PERF_WEATHER=storm`)
"Look" is the peak at the three look-around places, "route" the peak elsewhere (sampled every 6 frames); "max" every frame's.
| Backend | Tier | Weather | Route | Look | Max / budget | Margin | Paired p95 | Max frame | Hitches (start · run) | Streaming max | Triangles |
|---|---|---|---|---|---|---|---|---|---|---|---|
| WebGL | Low | schedule | 98 | 108 | 108 / 120 | 12 | 16.7 | 50.0 | 0 · 0 | 1.8 | 0.50 M |
| WebGL | Low | storm | 104 | 110 | 111 / 120 | 9 | 16.7 | 16.8 | 0 · 0 | 1.6 | 0.51 M |
| WebGL | Medium | schedule | 169 | 178 | 178 / 200 | 22 | 16.7 | 16.8 | 0 · 0 | 1.3 | 0.94 M |
| WebGL | Medium | storm | 175 | 181 | 182 / 200 | 18 | 16.7 | 50.0 | 0 · 0 | 1.1 | 0.94 M |
| WebGL | High | schedule | 269 | 281 | 281 / 300 | 19 | 16.7 | 50.1 → 16.8 | 0 · **1** → 0 | 1.0, 1.2 | 1.74 M |
| WebGL | High | storm | 247 | 290 | 291 / 300 | 9 | 16.7 | 16.8 | 0 · 0 | 1.0 | 1.77 M |
| WebGL | Ultra | schedule | 308 | 314 | 315 / 450 | 135 | 16.8 (096178b: **25.0**) | 33.4 | 0 · 0 | 1.1 | 2.50 M |
| WebGPU | Low | schedule | 101 | 107 | 108 / 150 | 42 | 16.7 | 33.3 | 0 · 0 | 1.8 | 0.55 M |
| WebGPU | Low | storm | 102 | 109 | 110 / 150 | 40 | 16.7 | 16.8 | 0 · 0 | 1.6 | 0.56 M |
| WebGPU | Medium | schedule | 173 | 179 | 180 / 250 | 70 | 16.7 | 50.1 → 16.8 | 0 · **1** → 0 | 1.2, 1.3 | 0.99 M |
| WebGPU | Medium | storm | 177 | 184 | 184 / 250 | 66 | 16.7 | 16.8 | 0 · 0 | 1.2 | 0.99 M |
| WebGPU | High | schedule | 272 | 283 | 283 / 400 | 117 | 16.7 | 16.8 | 0 · 0 | 1.2 | 1.85 M |
| WebGPU | High | storm | 251 | 292 | 293 / 400 | 107 | 16.7 | 50.1 → 33.3 | 0 · **1** → 0 | 1.1, 1.2 | 1.88 M |
| WebGPU | Ultra | schedule | 311 | 316 | 317 / 600 | 283 | 16.7 | 50.1, 66.7 | 0 · **3**, **3** | 1.2 | 2.63 M |
"→": the first run, then its one rerun. Every draw count is within budget on both renderers in both weathers (the tightest: WebGL Low and High in a storm, 9 under). Streaming max ≤ 1.8 ms everywhere (cap 2), JS systems p95 ≤ 1.9 ms, triangles within budget, the player never held. Ultra storm not run.

**The hitches.** None of the failing runs' long frames is script: Chrome's long-animation-frame entries show none over 50 ms or one with 0 ms blocking. They are runs of frames at two and three vsync intervals (33.3, 50.0 ± 0.1 ms; the gate counts frames over 50). WebGL High, WebGPU Medium and WebGPU High storm each had one, and none on their rerun. **Ultra is GPU-bound in the deodar forest:** on WebGPU 6–14 % of the grove turn's frames miss a vsync (also in route v3: 8–12 %), and two of three runs had 3 frames of 50–67 ms there or on the ridge road. On WebGL, 096178b's sweep failed on paired p95 25 ms: 3.5 % of frames over 20 ms, clustered in the grove's 14 s turn (26–32 % of its frames) and on the ridge road (25–31 %); route v3's 6 s turn had the same clusters (29–30 %, 2.4 % of all frames) and passed at 16.75, so it's the longer look-around exposing an existing cost, not a regression. Measured (dev server, vsync, the route to the grove): WebGL Ultra's grove turn 92 % of frames over 20 ms; with the buildings hidden 85 %; **with the trees hidden 0 %**. WebGPU Ultra 16 % / 15 % with the buildings hidden. The trees at Ultra, not P10's buildings; not fixed here (a tier tuning call: Ultra's `lod0M` 50 m or its vegetation cascades).

**Ultra's tree LOD0 50 → 40 m** (orchestrator, after the sweep; PRD §6.1: Ultra 60 fps on Dev, no frame over 50 ms): `TREE_TUNING.lods.ultra.lod0M` 40 (High 35), so fewer full-detail deodars draw and cast into the near cascades. `PERF_TIERS=ultra pnpm test:perf`, two runs each: WebGL paired p95 16.7, 16.7, max frame 33.5, 0 hitches; WebGPU 16.7, 16.7, max 33.4, 0 hitches (at 50 m: WebGPU 3 hitches in both runs, WebGL p95 25.0 once). Draws unchanged (315 / 450, 317 / 600; the LOD1 model is the same draw), triangles 2.33 M / 2.46 M (were 2.50 / 2.63). Streaming max 1.1–1.3 ms.

**Streaming.** `__DS__.buildings.stats()` now has `maxStepAt`, `steps`, `pieces`. The mandir's long step was its props' merge (the 7.8k-triangle peepal in one merged mesh, up to 3.1 ms), and hanging a finished build ran outside the job (up to 1.9 ms on its last frame); both are sliced now. Then a single collider creation cost 1.1–1.9 ms, every other ≤ 0.3: whichever is the physics world's ~990th collider (the same count whatever the box, with the mandir's boxes reversed), Rapier growing its storage once a session. POI colliders now come in 40 a frame and never on a frame with a build slice. Slices ≤ 1.3 ms, longest step ≤ 1.0 ms on every run.
Of 14 Low runs since, one (81b4a00, WebGL) read 2.1 ms at 95 % of the route, near the relay, with no POI work then (terrain's share of the phase, or a GC; unattributed); the rest stayed ≤ 1.8, their peaks at a third of the route (the mandir's colliders and slices). phase-09-done's own route (v2, WebGL Low, a worktree, 2 runs) read 0.9 and 0.5 ms: so streaming peaks over 1 ms on this route are new with P10's builds (by design: a 1 ms slice budget plus one step), and the relay's 2.1 hasn't been seen before P10 nor reproduced since.

## 2026-10-27 · Phase 9 (audio), Dev (M4 Pro), Chrome 1920×1080
- **The perf route at High with the audio running** (`pnpm test:perf`, the schedule's weather): WebGL and WebGPU each 13,370 frames over 223 s, every frame on vsync (frame and paired p95 16.7 ms), 0 hitches, JS systems p95 0.9 ms (budget 4), the `update` phase (where every audio system runs) p95 0.1 ms; draw calls 222 / 226, triangles 1.38 / 1.48 M (audio draws nothing).
- **Main thread** (`__DS__.systems()`, the slice in a storm, ?debug): `audio.spatial` 0.009 ms, `audio.weather` 0.007, `audio.ambience` 0.010, `audio.reverb` 0.026, `audio.subtitles` 0.009, `audio.fear`, `audio.radio`, `audio.music` ~0: **0.06 ms a frame together** (PRD budget 0.5).
- **Audio thread DSP** (Node, 128-sample blocks, % of real time at 48 kHz): rain 0.09 % idle / 1.4 % at a storm, insects 0.15 / 0.31 %, frogs 0.13 %, the river 0.6 % (trickle) / 1.4 % (torrent), the tanpura drone 0.7 % (only while the dread bed plays), heartbeat 0.02 % idle, the noise sources 0.1 % each: every idle bed together about 1 % of a core. Native nodes (HRTF panners, one active convolver) come on top; Chromium skips a convolver whose input is silent past its tail, so the six inactive reverb spaces cost nothing.
- **The whole tab's CPU** (`ps` cumulative times over 10 s windows, new-headless Chromium, the greybox with drawing off): before P9.9b's fix, audio running cost 32–39 % of a core against 7–12 % suspended (~25 % for audio): every reverb space was fed zeros through an eased-down gain, which Chromium still convolves, and silent beds, the dry rain, the off radio and the resting heart were rendered too. After feeding only the sounding reverb space, gating layers off their buses at zero, and trimming the longest impulses to 2.6 s: 10–16 % running against 6–8 % suspended (~3–8 % for audio). The CI runner's software GL made the difference visible first (e2e timeouts).
- **Bundle:** entry 103 KB gzip (unchanged), game chunk 1.52 MB gzip (+20 KB), the AudioWorklet module 15.5 KB, the synth worker 8 KB; recorded audio 520 KB (Opus).
- **CI:** every page load now renders a few seconds of audio in the synth worker; on the runner's software GL that pushed the boot and particles specs past 60 s, and the e2e moved to three shards (Known Issues).

## 2026-10-26 · Phase 8 (P8.1–P8.7), Dev (M4 Pro), Chrome 1920×1080

### Hotspots found and fixed (P8.7)
| # | Hotspot | Measured | Fix | After |
|---|---|---|---|---|
| 1 | **Ultra's volumetric light**: 64 steps at full resolution, the torch and up to 8 lamps | +7.8 ms a frame (WebGPU, rain at the junction); frame 14.3 ms uncapped; WebGL Ultra failed the perf route (paired p95 25 ms, 4 stalls of 51–117 ms) | 32 steps at ¾ resolution: TRAA (Ultra) accumulates the jitter that more steps were hiding. Tried: 32 at full res +4.0 ms, 64 at ½ res +2.0 ms | +2.3 ms; frame 9.4 ms (WebGPU), 13.8 ms (WebGL) |
| 2 | **TRAA on WebGL** | +2.2 ms (WebGPU: +0.74): its history and depth copies are blits on WebGL | Ultra on WebGL takes SMAA (`PostEffect.runsOn`), +0.6 ms | WebGL Ultra ≈ 12 ms a frame uncapped |
| 3 | **Lamps in the volume** (High, a fog bank at the junction: six lamps and the torch) | volumetric +2.25 ms | lamps take half the tier's samples (`VolumetricSource.samples`); their cones are wide and soft; no banding | +1.78 ms (frame 5.66 → 5.2 ms) |

Not a hotspot: **the river valley** (P7.7 noted ~15 ms "GPU" on the bank by the iron bridge in a fog bank). Uncapped it runs 5.4 ms a frame at High in a fog bank or a storm, rain and particles within noise: the old number was the WebGPU timestamp over-count above.

### Effect costs (`pnpm perf:post`, 1920×1080, uncapped; ms a frame)
| Effect | Tiers | WebGPU | WebGL | Notes |
|---|---|---|---|---|
| Volumetric light | all | Low 0.17 · Medium 0.33 · High 0.9–1.1 · Ultra 2.3 (was 7.8) | Low ~0 · Medium 0.25 · High 1.05 | depends on the lamps in view and the medium |
| AO (SSAO) | High, Ultra | 0.34–0.46 · 1.5 | 0.37 · 1.36 | |
| Bloom | Medium+ | 0.15–0.33 | 0.18–0.40 | 12 quads |
| FXAA / SMAA / TRAA | Medium / High / Ultra | ~0 / 0.35 / 0.74 | 0.11 / 0.63 / (2.2 → SMAA) | |
| Grade (LUT), lens, grain, vignette | all | within noise (≤ 0.16) | ≤ 0.2 | |
| Camera motion blur | Ultra, a setting | 0.08 still | 0.04 still | more when the camera turns |
| Rain, ambient particles | all | within noise | | the river view in a storm |

Whole frames (uncapped, the junction at 22:30 in rain, torch on): Low 1.2 ms · Medium 2.1–2.3 · High 4.3–4.7 · Ultra 9.4 (WebGPU); Low 1.7 · Medium 2.7–3.0 · High 5.7–6.5 · Ultra ~12 (WebGL, after the fixes). Dev High stays well under the 12 ms headroom target; Target (an M1-class GPU, several times slower) is untested.

### The perf route, P8.5 (the world, the schedule's weather; before the P8.7 fixes)
| Backend | Tier | Paired p95 | Max frame | Hitches (start · run) | Draw calls (scene) | Triangles |
|---|---|---|---|---|---|---|
| WebGL | Low | 16.7 | 16.8 | 0 · 0 | 112 / 120 | 0.45 M |
| WebGL | Medium | 16.7 | 16.8 | 0 · 0 | 192 / 200 | 0.91 M |
| WebGL | High | 16.7 | 50.0 | 0 · 0 | 238 / 300 | 1.55 M |
| WebGL | Ultra | **25.0** | 116.6 | 0 · **4** | 274 / 450 | 2.26 M |
| WebGPU | Low | 16.7 | 16.8 | 0 · 0 | 114 / 150 | 0.48 M |
| WebGPU | Medium | 16.7 | 16.8 | 0 · 0 | 197 / 250 | 0.96 M |
| WebGPU | High | 16.7 | 16.8 | 0 · 0 | 243 / 400 | 1.66 M |
| WebGPU | Ultra | 16.7 | 33.4 | **2** · 0 | 277 / 600 | 2.39 M |

Draw calls count the scene pass and its shadow maps (P8.1); the post passes come on top (Low 3, Medium 17, High 22, Ultra 21). WebGPU Ultra's two start stalls (1.5 s and 4.1 s) were the first drawn frame's compiles (shadow-pass variants, post quads) spilling into play; since P8.5 the loading screen waits for smooth frames, and a rerun had none.

### The perf route over the slice (P8.7, after the fixes)
`PERF_LEVEL=slice`: the same flight in the vertical slice's conditions: 18:30 in a drizzle, rain from 180 m down the highway, the storm from 560 m (its own lightning too), the reveal's strike and dying lamps at 790 m, then the bazaar and the ridge in the storm.

| Backend | Tier | Paired p95 | Max frame | Hitches (start · run) | Draw calls (scene) | Triangles | JS systems p95 |
|---|---|---|---|---|---|---|---|
| WebGL | Low | 16.7 | 16.8 | 0 · 0 | 109 / 120 | 0.45 M | 0.9 |
| WebGL | Medium | 16.7 | 16.8 | 0 · 0 | 191 / 200 | 0.91 M | 0.7 |
| WebGL | High | 16.7 | 50.0 | 0 · 0 | 237 / 300 | 1.55 M | 0.9 |
| WebGL | Ultra | 16.7 | 50.0 | 0 · 0 | 274 / 450 | 2.27 M | 1.2 |
| WebGPU | Low | 16.7 | 16.8 | 0 · 0 | 112 / 150 | 0.48 M | 0.8 |
| WebGPU | Medium | 16.7 | 83.3 → 16.8 | 0 · 1 → 0 | 195 / 250 | 0.96 M | 0.7 |
| WebGPU | High | 16.7 | 16.8 | 0 · 0 | 242 / 400 | 1.66 M | 0.9 |
| WebGPU | Ultra | 16.7 | 33.5 | 0 · 0 | 277 / 600 | 2.40 M | 1.2 |

WebGL Ultra, which failed in P8.5 (paired p95 25 ms, 4 stalls), now holds 60 fps through the storm. WebGPU Medium's first run had one 91 ms frame at 170 s on the ridge road with no script time (a first-use stall on the GPU, Known Issues); the rerun was clean. WebGL's few 50 ms frames are single missed vsyncs (two refresh intervals), under the hitch threshold.

**Uncapped** (`PERF_UNCAPPED=1`, frames as fast as the GPU allows; ms):

| Backend | Tier | Mean | p95 | Paired p95 | p99 | Max | Hitches |
|---|---|---|---|---|---|---|---|
| WebGL | High | 6.9 | **9.7** | 9.6 | 11.0 | 29.2 | 0 |
| WebGPU | High | 4.9 | **9.0** | 8.6 | 13.5 | 33.5 | 0 |
| WebGL | Ultra | 12.3 | 20.7 | 20.6 | 33.9 | 154.6 | 1 (the reveal, before its fix) |
| WebGPU | Ultra | 9.3 | 27.4 | 20.0 | 31.8 | 51.3 | 1 (the reveal, before its fix) |

Dev High holds the 12 ms headroom target with room to spare (p95 9.0–9.7 ms). Ultra's uncapped tail is long (the storm's volumetric light with eight lamps, TRAA, full-resolution AO; frames queue deep when nothing paces them), but capped it holds 60 fps on both backends (table above), which is Ultra's PRD target.

**The reveal hitched** in the first uncapped runs: 80–144 ms of script time at ~60 s, when the figure first appeared. three's `compileAsync` frustum-culls, so the warm-up never compiled anything outside the spawn view: the hidden figure (and any unique object out of sight). Fixed: the pipeline's compile lifts frustum culling while it compiles (nothing draws during the warm-up), and the figure waits parked far below the ground, drawn through the loading frames so its shadow passes compile too. After: 0 hitches on both backends (two runs each). One earlier High pair failed an assertion that wasn't captured; neither rerun reproduced it.
