# Performance log

What was measured, how, and what changed because of it (ARCHITECTURE §20). Newest first. Budgets are PRD §6.1's; "Dev" is the owner's M4 Pro, "Target" an M1/M2-class GPU (untested so far).

## How we measure
- **The perf route** (`pnpm test:perf`, `tests/e2e/perf-route.spec.ts`, local only): new-headless Chromium at 1920×1080, DPR 1, one test at a time. It records the start of play, then flies the player at 15 m/s along the highway from the dhaba junction, across the bazaar and up the ridge service road, stopping to turn full circles at the junction, the deodar grove and the meadow, and checks every frame against the tier's budgets: paired-frame p95 ≤ 18 ms, no frame over 50 ms (a hitch), JS systems p95 ≤ 4 ms, streaming ≤ 1.5 ms (cap 2), draw calls and triangles. `PERF_TIERS=low,medium,high,ultra` (High by default), `PERF_WEATHER=storm` (22:00 in that weather), `PERF_LEVEL=slice` (the vertical slice's conditions, P8.7), `PERF_UNCAPPED=1` (vsync and the frame-rate limit off, P8.7). Results: `test-results/perf.json`.
- **Under vsync a frame can't show headroom**: an easy frame and a hard one both take the refresh interval (16.7 ms at 60 Hz). The capped route says whether a tier holds 60 fps; `PERF_UNCAPPED=1` and `pnpm perf:post` say by how much.
- **Effect costs** (`pnpm perf:post`, `tests/perf/post-costs.ts`): the game with vsync off at 1920×1080, one held view (default: the dhaba junction, Night 3 22:30, rain, torch on), the mean frame time with every post effect on, then with each off; the difference is its cost. `--at x,z,yaw,pitch`, `--time`, `--weather`, `--features rain,particles` move the view and cost more than post. Run it against `pnpm dev` with nothing else drawing.
- **Not GPU timer queries** (P8.1): on Apple GPUs WebGPU sums each pass's begin-to-end timestamps, and Metal samples a pass's start before the pass it reads has finished; a chain of small post passes read 50 ms of "GPU" at a steady 100 fps. WebGL times one query at a time and lumps nested passes. `__DS__.gpuMs()` (stats-gl) is fine for one big pass, not for comparing post effects.
- **Hitches** in `?debug`: `__DS__.hitches()` and the `[debug] hitch …` warnings name the phase, the slowest systems and the shaders compiled that frame (P8.5).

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
