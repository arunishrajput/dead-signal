# DEAD SIGNAL: Product Requirements Document

| | |
|---|---|
| Owner | Project owner (solo, non-coding); built entirely by Claude Code |
| Status | v1.0 draft, 2026-10-24 |
| Related | `GDD.md` (design), `ARCHITECTURE.md` (how), `BUILD_PLAN.md` (when) |

## 1. Vision
An indie-quality psychological horror game that runs **entirely in the browser** with no install, as atmospheric as *Silent Hill*, *Outlast*, *Alan Wake* and *Kamla*, built on Indian folk horror. The player should feel the monsoon on their skin, distrust every voice, and remember the town's dead by name.

## 2. Goals and non-goals
**Goals**
1. A complete, polished 90–120 minute horror experience with three endings (GDD §5).
2. An open, streamed world (~2×2 km) explorable without loading screens after the initial load.
3. A stable 60 FPS on modern desktop hardware at the High tier, with scalable quality for weaker machines.
4. WebGPU-first rendering with automatic WebGL2 fallback and feature parity (some effects are reduced on fallback).
5. A maintainable, modular, well-tested codebase that a single AI developer can extend safely across many sessions.

**Non-goals (v1.0)**
- Mobile and tablet support, VR, multiplayer, user-generated content, mod support.
- Combat systems and weapons.
- Full voice acting by professional actors (lines are generated with ElevenLabs Eleven v4 instead; see ADR-0009).
- Monetization, accounts, telemetry, cloud saves.

## 3. Audience
- PC players aged 16+ who enjoy narrative horror (Outlast, Amnesia, SH, Kamla, Visage) and short, intense games.
- Players curious about Indian folklore; the diaspora.
- Sessions: 20–40 minutes (one night per sitting), saves anywhere at shrines.

## 4. Platform and browser support
| Browser (desktop) | Renderer | Support level |
|---|---|---|
| Chrome / Edge ≥ 121 (Win, macOS, ChromeOS, Linux) | WebGPU | **Primary.** Fully tested every phase |
| Safari ≥ 26 (macOS) | WebGPU | Supported. Tested at milestones (Phases 8, 12, 18) |
| Firefox ≥ 141 (Windows WebGPU) / other Firefox | WebGPU / WebGL2 | Supported. Fallback path tested at milestones |
| Any browser with WebGL2 + WASM + Pointer Lock + Web Audio | WebGL2 fallback | Supported with reduced effects (no compute: CPU or instanced rain, simpler volumetrics) |
| No WebGL2 | none | Friendly "unsupported" screen |

- **The browser matrix as tested (P18.4, 2026-12-10, M4 Pro, macOS):**

| Browser | Who checked | Renderer | Result |
|---|---|---|---|
| Chrome | the owner (the full game: New Game, the Prologue, Settings, Quit, Continue) | not itemized | worked as expected; nothing wrong |
| Edge | the owner, the same five steps | not itemized | worked as expected; nothing wrong |
| Safari | the owner, the same five steps | not itemized | worked as expected; nothing wrong |
| Firefox | the owner, the same five steps | not itemized | worked as expected; nothing wrong |
| WebKit 27.2 (Safari's engine, `pnpm perf:browsers`) | Claude, headless | WebGPU, High | greybox 60 fps, the slice 54 fps, 0 console errors |
| Chromium 156 (`pnpm perf:browsers`) | Claude, headless | WebGPU, High | greybox 57 fps, the slice 60 fps, 0 console errors |
| Playwright's Firefox | Claude, headless | — | won't launch headless on this Mac (as at P8.8); the owner's real Firefox covers it |
| Chrome, forced fallback (`?renderer=webgl`) | Claude, every phase's e2e and the perf tools | WebGL2 | full game; load and frame numbers in PERF_LOG |

  No workarounds were needed. Not covered: Windows and Linux (no machine), Target-class hardware (none available, PERF_LOG).
- **Milestone checks (P8.8, `node tests/perf/browsers.ts`, M4 Pro, macOS):** Playwright's WebKit 27.2 (Safari's engine) picks **WebGPU** at High and runs the greybox and the vertical slice with no console errors (50–100 fps at 1280×720); Chromium 156 the same. Firefox: Playwright's build would not launch in this environment, so the owner checks Firefox and real Safari (MANUAL_SETUP M8.1).
- **Input:** keyboard + mouse (required, with Pointer Lock); gamepad (should, via the Gamepad API).
- **Display:** 1280×720 minimum, 1920×1080 target, up to 4K with resolution scaling.
- **Hosting:** static files (CDN). No server logic. Must work offline after the first full load (should: service-worker cache). **As built (P19.4, ADR-0026):** Cloudflare Pages; a service worker, registered once play has begun (a first visit loads without it), caches the shell and every game asset in the background, so a reload with no network starts and plays the whole game; a new version is offered on the title.

## 5. Feature requirements
Priority: **M** must · **S** should · **C** could. "Phase" is where it's built (BUILD_PLAN).

| ID | Feature | Pri | Phase |
|---|---|---|---|
| F-01 | WebGPU renderer with automatic WebGL2 fallback and manual override | M | 1 |
| F-02 | Quality tiers (Low/Medium/High/Ultra) with auto-detection and per-setting overrides | M | 1, 8 |
| F-03 | First-person controller: walk, sprint, crouch, jump, stamina, lean (S), head-bob | M | 2 |
| F-04 | Flashlight with battery, flicker, shake, focus beam | M | 2 |
| F-05 | Asset pipeline (fetch, optimize, typed registry, license ledger) | M | 3 |
| F-06 | Procedural terrain with chunk streaming in workers, LOD, colliders | M | 4 |
| F-07 | Roads, forests (instanced, LOD, impostors), grass with wind, scatter | M | 5 |
| F-08 | Dynamic day/night cycle: sky, sun/moon, CSM shadows, night tuning | M | 6 |
| F-09 | Weather: rain, fog, volumetric light, wetness, lightning, transitions | M | 7 |
| F-10 | TSL post stack: tonemapping, AO, bloom, grading, grain, vignette, chromatic, fear-reactive | M | 8 |
| F-11 | Spatial audio engine: buses, HRTF, occlusion, reverb zones, procedural ambience, footsteps by surface | M | 9 |
| F-12 | Radio DSP and voice playback with subtitles | M | 9, 15 |
| F-13 | Modular buildings, POI prefabs, enterable interiors, doors | M | 10 |
| F-14 | Interaction system, item examine, documents reader | M | 11 |
| F-15 | Survival inventory (8 slots + key pouch), consumables, combine | M | 11 |
| F-16 | Radio item: tuning, direction-finding, static warnings, ghost broadcasts | M | 11, 15 |
| F-17 | Game flow state machine, title/pause/settings menus | M | 12 |
| F-18 | Save/load: IndexedDB slots, autosave, shrine saves, versioned migrations | M | 12 |
| F-19 | Accessibility settings (remap, subtitles, reduce motion, photosensitivity, FOV) | M | 12, 18 |
| F-20 | AI framework: navmesh tiles, perception, memory, HFSM, AI LOD | M | 13 |
| F-21 | Chudail (stalker, learning) | M | 13 |
| F-22 | Pishach pack, Nishi call mechanic, Listeners, hiding | M | 14 |
| F-23 | Horror Director (pacing, scare library ≥25), fear/heartbeat system | M | 14 |
| F-24 | Narrative systems: objectives, flags, triggers, scripted sequences, journal | M | 15 |
| F-25 | Midnight Broadcast event and the Other Kalaghat world shift | M | 15 |
| F-26 | Riddles and endings framework (3 endings + secret) | M | 15, 17 |
| F-27 | Full content: Prologue, Nights 1–5, 10 POIs, 25 tales, ~40 documents, ~20 ghost broadcasts | M | 16, 17 |
| F-28 | Credits and licenses screen generated from the asset ledger | M | 19 |
| F-29 | Gamepad support | S | 2, 18 |
| F-30 | Dynamic resolution scaling | S | 8 |
| F-31 | Offline play (service worker) | S | 19 |
| F-32 | Real-midnight easter egg | C | 17 |
| F-33 | Save export/import to a file | C | 12 |
| F-34 | Hindi UI language option (**deferred past 1.0** by the owner, 2026-12-10: the strings are in `content/strings` ready for a second language) | C | post-1.0 |

## 6. Non-functional requirements
### 6.1 Performance budgets
Reference hardware: **"Target"** = Apple M1/M2 (8-core GPU) or GTX 1660 / RTX 2060-class, 16 GB RAM, Chrome stable, 1920×1080. **"Dev"** = the owner's M4 Pro.

| Metric | Low | Medium | High (Target default) | Ultra |
|---|---|---|---|---|
| FPS target (p95 frame time) | 60 (≤18 ms) | 60 (≤18 ms) | **60 (≤18 ms)** on Target | 60 on Dev |
| Internal render scale | 0.67 | 0.8 | 1.0 | 1.0 (+TRAA) |
| Max device pixel ratio (before scaling; added P1.6 so 2× panels don't render 4× the reference pixels) | 1 | 1 | 1.5 | 2 |
| Draw calls / frame (WebGPU · WebGL2; the scene pass with its shadow maps, P8.1: full-screen post passes are counted apart) | ≤150 · ≤120 | ≤250 · ≤200 | ≤400 · ≤300 | ≤600 · ≤450 |
| Visible triangles | ≤0.8 M | ≤1.5 M | ≤2.5 M | ≤4 M |
| GPU texture memory | ≤256 MB | ≤512 MB | ≤768 MB | ≤1.2 GB |
| Shadow setup (sun/moon cascades reach 40 / 60 / 90 / 140 m, P6.3) | sun 1 cascade 1024², 0 local, no vegetation shadows (P5.8: trees and props are a third of Low's draw calls) | 2×2048², 1 local | 3×2048², 3 local | 4×4096², 2 local (P6.8: at most 6 shadow maps a material, the 16-texture limit) |
| Local lamps lit at once (pool, P6.6; shadowed = local shadows − the torch's) | 2 | 4 | 6 (2 shadowed) | 8 (1 shadowed) |
| View distance (chunk rings, 64 m chunks) | 3 | 4 | 5 | 6 |
| Vegetation density / grass radius | 0.4 / 20 m | 0.6 / 35 m | 0.85 / 55 m | 1.0 / 80 m |
| Rain drops at full rain / splash pool (P7.4) | 2,500 / 96 | 5,000 / 160 | 8,000 / 256 | 12,000 / 320 |
| Ambient particles (P7.7): fireflies / dust motes / eave drip spots / river mist layers | 60 / 600 / 64 / 1 | 100 / 1,200 / 96 / 1 | 160 / 2,000 / 128 / 2 | 240 / 3,000 / 192 / 2 |
| Volumetric fog (light shafts, P7.3) | height fog + 3 samples a light inline, full res (no render target) | 16 steps, ½ res | 32 steps, ½ res | 32 steps, ¾ res (P8.7: was 64 at full res, 7.8 ms at 1080p; TRAA accumulates the jitter) |
| Post effects (P8.1b: the grade LUT and a slight lens distortion on every tier) | tonemap, grade, lens, grain, vignette | + bloom, FXAA | + SSAO (½ res, 12 samples; P8.1: not GTAO, ADR-0017), chromatic, SMAA | + TRAA (WebGPU; SMAA on WebGL, P8.7), motion blur (opt), higher-quality AO (full res, 16 samples) |

**CPU frame budget (High, Target):** JS systems ≤ 4.0 ms total (AI ≤ 1.0, audio ≤ 0.5, streaming main-thread work ≤ 1.5 with a hard cap of 2.0, physics ≤ 1.0) and render submission ≤ 3 ms. Measured (P9, Dev, the slice in a storm): the audio systems 0.06 ms a frame together; the audio thread's DSP for every idle bed about 1 % of a core (`docs/PERF_LOG.md`).
**Hitches:** no frame over 50 ms during normal traversal (streaming, first-time shader compiles), verified by the perf E2E route. Shaders are pre-compiled behind the loading screen.

### 6.2 Loading and size
| Metric | Target |
|---|---|
| Time to title screen (cold, 50 Mbps) | ≤ 5 s |
| Title to playable (cold) | ≤ 15 s; warm cache ≤ 6 s |
| Initial JS (gzip/brotli) | ≤ 1.2 MB (the game chunk loads on "New Game") |
| Initial asset download before play | ≤ 60 MB |
| Total shipped assets | ≤ 400 MB, streamed by area |

### 6.3 Memory and stability
- JS heap ≤ 700 MB at High. **No unbounded growth**: a 30-minute traversal soak test stays within ±10% after warm-up (Phase 18).
- WebGPU device loss is handled: a recovery attempt, then a friendly reload prompt with the save intact.
- No unhandled promise rejections or console errors in normal play.

### 6.4 Persistence
- Saves never corrupt silently. Each save validates on load; invalid saves are quarantined, never deleted; older save versions migrate automatically.
- Settings persist separately from saves.
- *As built (P12, ADR-0021):* saves in IndexedDB (`ds:save:<slot>`: three manual slots at the Deep Sthaan shrines and an autosave), each slice versioned with migrations and validated before any is applied; a damaged save is moved to `ds:quarantine:<ms>-<slot>` (an optional slice's failure keeps a copy there and loads the rest); a save is written only when every slice's snapshot validates. Settings live under their own key (`ds:settings`, migrated once from the P1 localStorage file).

### 6.5 Accessibility
Remappable controls, toggle/hold options, subtitles (on by default) with size and background options, reduce motion, photosensitivity mode, FOV slider, mouse sensitivity/invert, colour-blind-safe UI glyphs, and a content and photosensitivity warning at boot.

### 6.6 Privacy and security
No analytics, no third-party scripts at runtime, no network requests other than the game's own static assets. Saves stay local. CSP-friendly (no `eval`; WASM allowed). **As shipped (P19.2, ADR-0026):** the site sends a Content-Security-Policy (`public/_headers`) that allows only its own origin for scripts, styles, fonts, images, media, workers and requests; our code needs no `eval`, but three's Basis (KTX2) transcoder builds functions with `new Function` in its workers, so the policy carries `'unsafe-eval'` for it. `vite preview` sends the same headers, so the e2e suite runs under the policy.

### 6.7 Code quality
TypeScript strict; Biome-clean; unit tests for all pure logic (target ≥ 70% line coverage in `engine/` and in game logic modules); E2E smoke for boot on both renderers; layer rules enforced; CI green on `main`.

## 7. Success metrics
1. The perf E2E route (highway → bazaar → haveli → ghat → station) holds p95 ≤ 18 ms at High on Dev with headroom (≤ 12 ms), and meets the Target estimates.
2. A full playthrough to each ending completes with no blocker bugs (scripted E2E with debug skips, plus one manual-style run).
3. Zero console errors in an E2E run of the full story skeleton.
4. Owner playtest feedback: "scared", "wanted to know what happened to Sharda", "the radio felt essential".
5. CI green and every phase tagged.

## 8. Constraints and assumptions
- Single developer (Claude Code) working in session-sized phases; the owner does manual steps.
- Assets: procedural, self-generated (code or headless Blender) and CC0/compatible-license only (ASSETS.md).
- Voice lines are generated by Claude with ElevenLabs Eleven v4 through the API (owner's paid plan; key in `.env.local`, ADR-0009). The owner approves the casting.
- Static hosting (Cloudflare Pages planned; Vercel or Netlify are alternatives). The repo is private.

## 9. Risks
| Risk | Impact | Mitigation |
|---|---|---|
| WebGPU/TSL API churn or gaps (three r18x) | High | Pin versions; Phase 1 spike validates the pipeline on both backends; isolate renderer code in `engine/render`; ADR-0001 records the fallback plan |
| drei/R3F helpers incompatible with WebGPURenderer | Medium | Allowlist of drei helpers; write our own when needed |
| Asset fidelity (no artists) | High | Strong art direction through lighting, fog and post (darkness hides detail); CC0 libraries; headless Blender procedural modelling; consistent material layering |
| Creature animation quality | High | Procedural animation plus CC0 rigs; horror hides it (darkness, brief glimpses, jerky motion is *on-theme*) |
| Scope creep / content volume | High | Phased plan, MoSCoW, data-driven content, content phases split in two |
| Performance on integrated GPUs | Medium | Tiers, DRS, budgets checked by perf E2E every perf-relevant phase |
| Safari or Firefox quirks | Medium | Milestone browser passes; feature detection; fallbacks |
| Browser memory limits from streaming | Medium | Ref-counted assets, chunk unloading, soak test |
| Session interruptions (rate limits) | Medium | Per-task commits, PROGRESS.md, briefs, SessionStart hook (SESSION_PROTOCOL) |
| Cultural misrepresentation | Medium | GDD §14 cultural care rules; owner review of content phases |

## 10. Glossary
**Chunk:** a 64×64 m world tile, the unit of streaming. **POI:** point of interest (authored location). **Tier:** quality preset. **TSL:** Three.js Shading Language (node-based shaders compiling to WGSL/GLSL). **SaveSlice:** a module's versioned, validated piece of the save file. **Director:** the pacing AI that schedules scares and threats. **Other Kalaghat:** the world variant during the Midnight Broadcast. **Tale:** one of 25 narrative collectibles.
