# DEAD SIGNAL: Assets

Everything visual or audible comes from one of three origins: **procedural** (generated in code), **self-generated** (our own scripts, e.g. headless Blender), or **third-party with a compatible license**, always recorded in the manifest and credited.

## 1. Pipeline
```
assets/manifest.json  ──pnpm assets:fetch──▶  assets-src/  (raw, gitignored, reproducible)
        │                                         │
        └────────────── pnpm assets:build ◀───────┘
                              │
            ┌─────────────────┼─────────────────────────┐
            ▼                 ▼                         ▼
   public/assets/**     src/generated/assets.ts    public/credits.json
   (optimized,          (typed AssetId registry)   (license ledger → in-game Credits)
    committed)
```
- **Fetch** (`pnpm assets:fetch [--only <id>,…] [--force]`) is idempotent: `assets/fetch.lock.json` (committed) records each entry's request key and every file's sha256, so an entry whose files are on disk with the locked hashes is skipped without a network request. Provider checksums (Poly Haven md5) are verified on download, and a file that changed upstream is reported. Requests go one at a time with a 500 ms gap per host, retries with backoff on 429/5xx, and an identifying User-Agent, within each provider's terms. Downloads use provider-neutral names (`albedo`, `normal`, `arm` or `ao`/`rough`/`metal`, `hdri.exr`; glTFs keep their relative paths) so the build needs no provider knowledge.
- **Blender** entries (`source: "blender"`, P3.7) are generated, not downloaded: `pnpm assets:fetch` runs `scripts/blender/run.sh <script.py> <out.glb> [args]` (headless, `--factory-startup`, a Python error fails the run) into `assets-src/<id>/<name>.glb`, keyed by the script's hash, its `args` and the Blender version, so an unchanged generator is skipped. Generators are deterministic (no randomness, fixed names; the same Blender version writes byte-identical files). Without Blender, a source generated earlier still builds; otherwise fetch points at MANUAL_SETUP M0.3. `scripts/blender/run.sh --version` prints the version it would use (`$BLENDER`, then the macOS app, then `blender` on PATH).
- **Manual** entries (`source: "manual"`) are files the owner downloads (login-gated sources). Fetch checks `assets-src/manual/<id>/…` and prints the MANUAL_SETUP section if they're missing.
- **Build** (`pnpm assets:build [--only <id>,…] [--force]`) is deterministic: the same inputs give byte-identical outputs (verified with `--force` twice in P3.3: every encoder runs bit-exact, the generated files are sorted and carry no timestamps). A local cache (`assets-src/.build-cache.json`, gitignored) skips entries whose inputs, preset, encoder settings and tool versions are unchanged. A full build deletes outputs no entry produces any more. (The KTX2 transcoder ships with the code: three's KTX2Loader references it and Vite emits it, ARCHITECTURE §18.) It prints a size report and enforces budgets (§5): over-budget triangles, bones, file size, total or initial download fail the build; always-loaded texture memory past the Low tier warns.

## 2. Sources and licenses
| Source | Content | License | Access | Notes |
|---|---|---|---|---|
| **Poly Haven** (polyhaven.com) | PBR textures, HDRIs, some models | CC0 | Public API (`api.polyhaven.com`), scripted | Credit voluntarily in Credits |
| **ambientCG** (ambientcg.com) | PBR materials | CC0 | Public API (v2), scripted | |
| **Kenney** (kenney.nl) | Props, UI, **audio packs** | CC0 | Direct zip downloads, scripted when the URLs are stable | |
| **Quaternius** (quaternius.com) | Characters (rigged/animated), nature, props | CC0 | Some downloads are hosted on third-party drives: **manual** if not scriptable | Good base rigs for creatures |
| **OpenGameArt** | Mixed | Only **CC0** or **CC-BY 4.0** items | Per-item | Check each license file |
| **Freesound** | SFX | Only **CC0** (CC-BY 4.0 with credit) | Needs an account: **manual** | Record each sound ID |
| **Sonniss GDC bundles** | Pro SFX | Royalty-free, commercial OK, no attribution required; **raw redistribution not allowed** | Large manual downloads | Only processed derivatives ship |
| **Mixamo** | Animations | Free with an Adobe account; may be used in games; **not redistributable standalone** | Manual | Documented exception; only baked into our glbs |
| **Google Fonts** | Fonts (Noto Sans Devanagari, Mukta, Kalam, Special Elite, …) | OFL / Apache 2.0 | Scripted through **Fontsource** (the same families as npm packages on jsDelivr, pinned versions, a woff2 per script subset): manifest `source: fontsource` | Self-hosted woff2 |
| **ElevenLabs** (elevenlabs.io), model `eleven_v4` | Voice lines (VO) | Commercial licence on the owner's paid plan (Starter since 2026-12-04; Creator before) | API, scripted (`scripts/audio/generate-vo.ts`; key in `.env.local`) | ADR-0009. Voice Library / Voice Design voices only; no cloning of real people. Manifest `source: elevenlabs` |
| **Procedural / self-made** | Geometry, textures (TSL), audio (worklets), Blender-script outputs | Ours | — | Listed as `source: procedural` or `blender` |

**Audio (P9.5):** 41 CC0 footsteps from Kenney's **Impact Sounds** (concrete, grass, snow used as gravel, wood, carpet; tin and glass impacts layered over stone) and **RPG Audio** (dirt steps), one manifest entry per file picked from the pack's zip (`files`); `pnpm assets:fetch` downloads each zip once per run (`memoizeBytes`). Built to Opus/WebM, 304 KB for all 41. **P9.7–P9.9b:** two CC0 test lines from Kenney's **Voiceover Pack** (`vo/test-*`, `dev` group, until P15's lines) and 18 from **RPG Audio** for the ambience and P10–P11 (timber creaks, doors opening and closing, a metal latch and click, cloth, page turns): 520 KB of audio in all. Everything else heard in P9 is synthesized (`engine/audio/dsp`). Optional richer recordings: MANUAL_SETUP M9.1 (Sonniss GDC bundle, Freesound CC0). Decoded Opus can overshoot a sharp transient's peak by ~3 dB (the build caps the PCM at −1.5 dBTP; a 0.1 s concrete step decodes at +1.4 dBTP): harmless in Web Audio's float graph, where the buses and the master limiter follow.

**Used so far (P3):** Poly Haven only: 14 PBR texture sets, 2 night HDRIs (reference, `dev` group) and 1 model (the pipeline sample), all CC0, every one listed in `assets/manifest.json` and `public/credits.json`. ambientCG's API refused connections throughout P3 (the fetcher supports it, tested against its documented v2 shape); Kenney, Quaternius and manual sources arrive with the content that needs them.

**Roadside (P5.7):** fonts Mukta Bold (road signs) and Kalam Bold (hand-painted boards), OFL 1.1, Latin + Devanagari subsets (`font/mukta-bold-01`, `font/kalam-bold-01`, ~128 KB each); Blender generators for a goods truck and a sedan (`scripts/blender/vehicle.py --kind truck|sedan`: `mdl/truck-01`, 1.3k triangles, "HORN OK PLEASE" on the tailgate; `mdl/sedan-01`, 0.4k), fictional makes; the P3.7 electric pole (`mdl/electric-pole-01`) now stands along the roads.

**Documents (P11.6):** four more Fontsource faces, all OFL 1.1, weight 400, group `world-core`, loaded by CSS `@font-face` only when a page uses them (`ui/documents/document-fonts.ts`): handwritten pages in **Kalam Regular** (Indian Type Foundry; Latin + Devanagari, `font/kalam-regular-01`, 129 KB); typed pages in **Lekton** (ISIA Urbino, a monospace after Olivetti typewriter faces; Latin, `font/lekton-regular-01`, 9 KB) with **Glegoo**'s Devanagari (Eduardo Tunni and the Lohit Fonts Project; an even, monoline stroke like a Hindi typewriter's; `font/glegoo-regular-01`, 23 KB); printed pages in **Martel** (Dan Reynolds; Latin + Devanagari, `font/martel-regular-01`, 63 KB) under **Mukta Bold** headlines (`font/mukta-bold-01`, P5.7). 224 KB for the four. Special Elite and Tiro Devanagari Hindi were the first choices, but the build reads each subset's `unicode-range` by its CSS comment (`/* <pkg>-<subset>-<weight>-normal */`, `fontRanges` in `scripts/assets/providers.ts`), which misparses a package whose name has a hyphen (`special-elite-latin-…` gives the subset `elite-latin`): until that is fixed, only one-word Fontsource families build.

**Props (P10.7):** 18 period props (GDD §13, no brands) from one Blender generator, `scripts/blender/props.py --kind <kind>`, all `category: props`, preset `prop`, group `world-core`. Real-world metres, standing on y = 0, front +Z, pivot at the footprint's centre. Each part's colour rides in a `Col` attribute and the parts join by surface, so a prop is one mesh (one draw) per material: `wood`, `rope`, `paint`, `metal`, `plastic`, `jute`, `concrete`; plus the plain materials the runtime finds by name: `glass` (alpha 0.3, blended, double-sided: the lantern's globe, the tea glasses), `flame` (the lantern's wick flame, for P10.5) and `dial` (the radio's tuning scale). No textures. Furniture: `mdl/charpai-01` (1,880 tris), `mdl/bench-wood-01` (120), `mdl/table-wood-01` (180), `mdl/stool-wood-01` (108), `mdl/shelf-wood-01` (168), `mdl/tea-counter-01` (204), `mdl/almirah-steel-01` (316), `mdl/tin-trunk-01` (344). Household: `mdl/phone-rotary-01` (624), `mdl/radio-transistor-01` (408), `mdl/lantern-hurricane-01` (726), `mdl/kettle-01` (532), `mdl/glass-tray-01` (580), `mdl/stove-pressure-01` (514), `mdl/gas-cylinder-01` (856). Street: `mdl/bicycle-01` (2,052), `mdl/sacks-01` (1,296), `mdl/hand-pump-01` (428). 4–28 KB each after meshopt, 189 KB for all 18. **The Pishach (P14.4),** CC0 recordings from OpenGameArt: `sfx/pishach-screech-01` (`scream_01` from "80 CC0 creature SFX" by rubberduck), `sfx/pishach-snarl-01..03` (cut from "Monster snarls" by Darsycho), `sfx/pishach-hit-01` (`bfh1_hit_02` from "75 CC0 breaking / falling / hit sfx" by rubberduck). Its body is procedural (no model file). Kenney's impact-pack URL now returns an HTML page, so new Kenney entries won't fetch. **Hide spots (P14.7),** same generator: `mdl/water-tank-01` (a black ribbed plastic tank on a concrete plinth, 1.1 m across, 1.3 m tall; `paint`, `concrete`: its plastic drawn as `paint`, since a `plastic` slot of its own cost the dhaba's shell 4 draws on High, P14.9) and `mdl/woodpile-01` (split pyre wood stacked in five rows on two bearers, 1.8 × 0.9 m; `wood`), ~45–50 KB each. **Bazaar (P10.6),** from the same generator: `mdl/transformer-01` (2,666 tris, 40 KB: the double-pole distribution transformer, two 8.4 m concrete poles 2.6 m apart, tank, bushings, drop-out fuses and the LT fuse box at chest height on the right pole's front; colliders are the prefab's own boxes), `mdl/radio-parts-01` (1,538, 26 KB: a radio repairer's bench clutter) and `mdl/radio-valve-01` (252, 10 KB: a tabletop valve set, its scale in `dial`). **Mandir (P10.6),** same generator (no deity's image or likeness anywhere, GDD §14): `mdl/temple-bell-01` (1,352 tris, 14 KB: a brass ghanta on three chain links with its clapper; it hangs from its origin, down from y = 0, so it's placed at the beam's underside), `mdl/diya-01` (326, 8 KB: a clay lamp with oil, a wick and its `flame`, the flame's centre at (0, 0.05, 0.068)), `mdl/donation-box-01` (200, 6 KB), `mdl/brass-vessels-01` (1,524, 21 KB: thali, lota, kalash with mango leaves and a coconut, hand bell, incense), `mdl/sindoor-stone-01` (1,176, 24 KB: a rough field stone and two small ones smeared with sindoor on a stone pedestal, garlanded), `mdl/garland-01` (1,236, 25 KB: a marigold swag 1.2 m between its ends, hanging from its origin), `mdl/temple-doorway-01` (920, 14 KB: carved wooden bands, rosettes, a lotus medallion and a stone threshold round a 1 × 2 m opening, mounted on a wall's outside face) and `mdl/temple-finial-01` (1,480, 20 KB: amalaka and kalash). The mandir's props use one more surface, `leaf` (vertex-coloured, roughness 0.62; leaves are double-sided by geometry), and otherwise only `wood`, `concrete`, `jute`, `metal`, `paint` and `flame`, so the mandir draws 7 prop batches. **`mdl/peepal-01`** (7,776 tris, 132 KB) is `category: trees` (ASSETS §5's 8k tree budget; the props budget is 3k), so it ships under `models/trees/`: a grey fluted trunk on buttress roots with kalava threads, four limbs splitting twice, 1,500 drooping heart-shaped leaf cards (~2.5× life) on the clusters' outer shells, a few in coppery new leaf; static (it doesn't sway with the wind like the procedural trees).

**Props (P16):** the content phase's props, each a Blender script importing `props.py`'s or `vehicle.py`'s helpers (no edits to those), all `category: props`, preset `prop`, group `world-core`, one vertex-coloured material per prop where possible. `scripts/blender/props-prologue.py`: `mdl/jeep-01` (the station's hill jeep, white with a blue band, a canvas hood), `mdl/barricade-01` (a striped roadworks board on A-frames), `mdl/gate-iron-01` (the relay station's chained double gate). `scripts/blender/props-town.py` (the Talkies): `mdl/projector-01`, `mdl/film-cans-01`, `mdl/cinema-seats-01`, `mdl/screen-curtain-01`, `mdl/rewind-bench-01`; `vehicle.py --kind bus`: `mdl/bus-01` (2,932 tris: the asset build caps props at 3k). `scripts/blender/props-phc.py`: `mdl/hospital-bed-01`, `mdl/drip-stand-01`, `mdl/saline-crate-01`, `mdl/medicine-bottles-01`, `mdl/file-rack-01`, `mdl/morgue-slab-01` (sheeted, no body modelled), `mdl/school-bell-01`, `mdl/slippers-01`, `mdl/slippers-row-01` (228–1,792 tris each). The Post Office's are its brief's (P16.4).

**Props (P17):** Nights 3–5's places, each a Blender script by that place's builder (briefs P17-T1/T2/T3), the same conventions as P16's (`category: props`, preset `prop`, group `world-core`, ≤ 3k triangles). `scripts/blender/props-haveli.py` (20, 156–1,742 tris): the pact `mdl/ledger-01`, `mdl/reel-recorder-01`, the prayer door's `mdl/combination-lock-01`, `mdl/safe-01`, `mdl/brass-lamps-01`, `mdl/portrait-frame-01`, `mdl/takht-01`, `mdl/hookah-01`, `mdl/cradle-01`, `mdl/palang-01`, `mdl/dressing-table-01`, `mdl/chulha-01`, `mdl/thali-place-01`, `mdl/thalis-01`, Dinesh's `mdl/chair-wood-01`, `mdl/two-in-one-01`, `mdl/debris-01`, the baoli's `mdl/sluice-valve-01`, `mdl/chunni-01` and `mdl/baoli-silt-01`. `scripts/blender/props-ghat.py`: `mdl/pyre-01`, `mdl/pyre-embers-01`, `mdl/clay-pots-broken-01`, `mdl/ghat-bell-01`, the iron bridge's `mdl/truss-bridge-01` (2,216) and `mdl/bridge-abutment-01`; `scripts/blender/bargad.py`: the banyan `mdl/bargad-01` (7,222, a tree's budget) with its crown `mdl/bargad-leaves-01` (7,900). `scripts/blender/props-relay.py` (33): the station's `mdl/transmitter-01`, `mdl/ht-switch-01`, `mdl/generator-diesel-01` (1.9k), `mdl/mixing-desk-01`, `mdl/tape-machine-01`, `mdl/microphone-01`, `mdl/on-air-lamp-01`, `mdl/studio-glass-01`, `mdl/wall-map-01`, `mdl/chair-office-01` (renamed at the merge: T1 had made `mdl/chair-wood-01` too), the quarters' `mdl/two-in-one-02` (likewise), `mdl/height-marks-01` (lettered in Kalam, OFL) and their furniture and yard. **Figures:** `scripts/blender/vetala.py` (`mdl/vetala-hang-01`, `mdl/vetala-cling-01`, 8,720 tris each, its face the `vetala-face` material the runtime paints with static) and `scripts/blender/sharda.py` (`mdl/sharda-mic-01`, `mdl/sharda-hush-01`, ~11.8k each, from Quaternius's CC0 Regular Female); still poses, no rig. **Coded item models** (P17.0, `game/items/item-models.ts`): `jerrycan` (the diesel), `crank` (the starting handle), `mashaal`.
**Polish (P18.7):** `tex/stone-wall-01`, Poly Haven's **Castle Wall Slates** (Rob Tuytel, CC0, `pbr-1k`, 2.5 m a tile, 1.6 MB in `world-core`, now 43.4 MB of the 60 MB initial download) for a new kit slot, `stone`: the dry-stone walls of the haveli's ground storeys and the baoli (`slate`, Grey Roof Tiles, read as square tiles on a wall; slate stays for roofs, flagged floors and stairs). `mdl/studio-glass-01`'s two panes are single faces now, not 6 mm boxes: the double-sided `glass` showed two layers a box, four across the window (148 tris, was 168). Regenerated with **Blender 5.3.1** (reinstalled 2026-12-10; every other Blender source is still 5.2.3's, so a full `assets:fetch` would regenerate them all under the new version's key).
**Workers and asset ids:** parallel briefs must reserve their new asset ids (P17's T1 and T3 both made `chair-wood-01` and `two-in-one-01`; the second set was renamed at the merge, the shared `assets-src/` link keeping only the last build).

**Scans for scatter (P5.4):** Poly Haven `rock_07`, `boulder_01`, `dead_tree_trunk`, `tree_stump_01` and `root_cluster_01` (CC0) as `mdl/rock-01`, `mdl/boulder-01`, `mdl/log-01`, `mdl/stump-01`, `mdl/roots-01`, simplified from 28k–225k to 0.9–2.5k triangles (`maxTris`) with a 35% LOD1 (`scan-lod`). Their fern and shrub scans are thousands of alpha-cut leaves (52k triangles for `shrub_02`) that don't survive simplification, so ferns and bushes are procedural like the trees.

**Procedural (P5):** the trees (deodar, chir pine, banj oak) and the ferns and bushes are generated in code (`engine/procgen/tree.ts`; Poly Haven's scanned trees are 0.4–17 M triangles, ADR-0014), their foliage atlas is drawn on a canvas at load and their impostors are baked at load: no files. The bark uses `tex/bark-pine-01`. Road and vegetation noise comes from a texture baked at startup (`engine/render/tsl/noise-texture.ts`).

**Not allowed:** NC (non-commercial), ND, "free for personal use", unknown licenses, ripped game or film assets, real brand logos or trademarks, likenesses of real people, AI-generated content that imitates real brands or people. CC-BY-SA only after asking the owner (its share-alike terms carry over to derivatives).

**Creatures (P13.5):** `mdl/chudail-01`, from Quaternius's **Universal Base Characters** (CC0, https://quaternius.com/packs/universalbasecharacters.html): `Superhero_Female_FullBody` (glTF + .bin + the dark-skin albedo). The official download is itch.io only (not scriptable), so it's fetched from a public GitHub mirror pinned at a commit (`ryanfitzpatrickio/threejs-playground@bec6cda`, raw URLs in the manifest, sha256 in the lock), `source: quaternius`, `license: CC0`, credited. `scripts/blender/chudail.py` composes it: the rig pruned to 23 bones, the rest pose made wrong (1.86 m, arms ×1.13 long and ×0.8 thin), pale skin baked into vertex colours, a dirty off-white sari (blouse, pleated skirt with a torn, mud-stained hem and a faded red border, the pallu over the left shoulder) and 150 ribbon strands of black hair over her face: **18,558 tris, 198 KB, no textures**, 2 materials (within §5's creature budget). **Sounds (P13.7):** OpenGameArt CC0 `Baby Sound Effect` (TokyoGeisha) for the lure and the second scream of `Female high-pitched scream SFX` (WuxiaScrub) for the catch (`trim`).

## 3. Manifest entry (shape; the zod schema in `scripts/assets/schema.ts`)
`assets/manifest.json` is `{ "version": 1, "assets": [ … ] }`. `pnpm assets:validate` (and a unit test in `pnpm check`) checks the schema, unique IDs, and that referenced Blender scripts and MANUAL_SETUP sections exist.
```json
{
  "id": "tex/forest-floor-01",
  "type": "texture",
  "title": "Forest Leaves 02",
  "source": "polyhaven",
  "sourceId": "forest_leaves_02",
  "license": "CC0",
  "author": "Rob Tuytel",
  "attribution": "Forest Leaves 02 by Rob Tuytel, Poly Haven (CC0)",
  "preset": "pbr-1k",
  "group": "world-core",
  "sizeM": 3,
  "notes": "Terrain splat layer: forest floor"
}
```
| Field | Rule |
|---|---|
| `id` | `<prefix>/<kebab-name>-NN` (§6); the prefix must match `type`: `tex`, `mdl`, `hdri`, audio `sfx`/`amb`/`vo`/`music`, `font`. Voice lines from the VO pipeline are `vo/<line-slug>`, unnumbered (§4.2) |
| `type` | `texture` · `model` · `hdri` · `audio` · `font` (P5.7) |
| `source` | `polyhaven` · `ambientcg` · `kenney` · `quaternius` · `url` · `manual` · `procedural` · `blender` · `elevenlabs` · `fontsource`; each source allows only some types and licenses (§2) |
| `sourceId` | Provider ID; required for `polyhaven`, `ambientcg`, `elevenlabs` (the VO line key), `fontsource` (the package, e.g. `mukta`) |
| `url` | https download (file or zip); required for `kenney`, `quaternius`, `url`. `files` lists the zip members to keep |
| `sourceUrl` | https page credited in-game; derived for `polyhaven`/`ambientcg`, required for other third-party sources |
| `manual` | `{ section: "M3.1", files: [...] }`: required for `manual`; the section must exist in MANUAL_SETUP |
| `script` | `scripts/blender/<name>.py`; required for `blender` |
| `license` | `CC0` · `CC-BY-4.0` · `OFL-1.1` · `Apache-2.0` · `Sonniss-RF` · `Mixamo` · `ElevenLabs` · `Own` (procedural, blender, and a voice line the owner recorded, §4.2) |
| `title`, `author`, `attribution` | Credits ledger text (§7) |
| `preset` | A key of the type's table in `scripts/assets/presets.ts` (§4) |
| `group` | `boot` · `title` · `world-core` · `dev` (viewer only) · `poi-<name>` (ARCHITECTURE §18) |
| type-specific | model: `maxTris` (P5.4: LOD0 is first simplified to at most this many triangles with meshopt's `Permissive` mode, since scans' fragmented UV atlases stop the normal simplifier at seams; then the preset's chain) · texture: `maps` (outputs; default `albedo`, `normal`, `orm`), `sizeM` (tile size in metres), `flatten` (`{ sigma }`: terrain layers; the albedo's colour variation larger than ~sigma × the tile is divided out in linear light with a wrap-around Gaussian and replaced by the mean colour, so the tile doesn't read as a lattice; P4.7, `flattenAlbedo` in `build-texture.ts`) · model: `category` (`trees`, `bushes`, `rocks`, `props`, `building-kit`, `buildings`, `creatures`: the output folder and its §5 budget) · audio: `loop` · font: `family` (the CSS family registered at runtime), `version` (the Fontsource version, pinned), `weight`, `subsets` (`latin`, `latin-ext`, `devanagari`) |

**Since P13:** `urls` (several plain downloads instead of `url`, each kept by file name; kenney/quaternius/url only), `script` on a **downloaded** model (a Blender composer: the downloads land in `assets-src/<id>/in/`, the script runs with `--in <dir>` and writes `<name>.glb`; keyed by the downloads, the script's hash, its args and the Blender version), and on audio `trim: { fromS, toS }` (one sound cut out of a longer recording before levelling). Blender's glTF exporter drops COLOR_0's alpha, so cloth share travels as its own `_SHARE` attribute; the build quantizes it to a normalized u16 scalar, which WebGPU can't read as a single component (`ChudailBody` decodes it to float once).

## 4. Formats and processing presets
| Type | Runtime format | Preset notes |
|---|---|---|
| Albedo / ORM textures | KTX2 **ETC1S** (Basis) with mipmaps | 1K default; 2K hero; 512 far/minor |
| Normal maps / hero textures | KTX2 **UASTC** + zstd | Normals at 1K |
| Models | glb + **meshopt** (EXT_meshopt_compression), textures KTX2 | dedup, prune, weld, quantize; LOD chain via simplify |
| HDRIs | Reduced-size KTX2 (or EXR) for PMREM | ≤ 2K, night and dusk only |
| Audio | **Opus in WebM** (decided P9.9a, ADR-0004: `node scripts/audio/decode-check.ts` decodes both candidates in Playwright's Chromium 156 and WebKit 27.2; Opus/WebM decodes sample-exact in both, AAC/.m4a decodes too but WebKit keeps the encoder's padding, +15 ms on a 1.5 s file, so loops click; Opus is also ~30 % smaller for stereo beds). AAC stays a build switch (`AUDIO_FORMAT` in `scripts/assets/presets.ts`), unused | SFX mono 96 kbps; ambience stereo 128 kbps; VO mono 64–96 kbps; loudness SFX −18 LUFS, ambience −23, VO −16 (pre-radio-DSP). **Short sounds** (under loudness gating's 400 ms, e.g. footsteps) measure −inf: the build measures them looped 16× and applies a plain gain to the target, capped at the −1.5 dBTP peak (`shortSoundGainDb`) |
| Fonts | woff2, subset (Latin + Devanagari) | Fontsource's subsets as published: the build copies each subset's woff2 and reads its `unicode-range` from the weight's CSS; the runtime registers one `FontFace` per subset (`acquireFont`), so canvas text mixes scripts in one family |

Tools: `@gltf-transform/core` + `functions` (API, not the CLI), `meshoptimizer` (encoder + simplifier), `sharp` (resize, ORM packing), **KTX-Software's `ktx create`** (the successor of `toktx` in the same package; see MANUAL_SETUP M0.2), **ffmpeg**, optional **Blender** headless (`/Applications/Blender.app/Contents/MacOS/Blender -b -P script.py -- args`).

### 4.1 What the build does (P3.3; presets in `scripts/assets/presets.ts`)
| Type | Presets | Steps |
|---|---|---|
| Texture | `pbr-512`, `pbr-1k` (default), `pbr-2k-hero` | sharp downscales to fit (lanczos3; colour filtered with gamma, never upscaled), packs `ao`/`rough`/`metal` into ORM when the source has no `arm`; then `ktx create` with mipmaps: albedo sRGB ETC1S (RGBA only when the source has real transparency), ORM linear ETC1S, normal linear UASTC + zstd 18 with `--normalize` and no RDO; hero colour UASTC with RDO λ 1. Out: `textures/<name>/{albedo,normal,orm}.ktx2` |
| Model | `prop`, `prop-lod` (LODs 1/0.5/0.25, error 0.01), `hero` (2K, UASTC colour), `scan-lod` (LODs 1/0.35, error 0.05; with the entry's `maxTris`) | gltf-transform `dedup → prune → resample → weld`, an optional LOD chain (sibling scene nodes `LOD0…n` sharing materials and textures), every texture → KTX2 like above (normals UASTC), `meshopt` (EXT_meshopt_compression + KHR_mesh_quantization). Out: `models/<category>/<name>.glb` |
| HDRI | `hdri-1k`, `hdri-2k` | Poly Haven EXR at the preset width → `ktx create` RGBA16F + zstd 19, no mips (PMREM makes its own); re-encoded with `--scale` if a source is wider. Out: `hdri/<name>.ktx2` |
| Audio | `sfx`, `ambience`, `vo`, `music` | ffmpeg two-pass `loudnorm` (linear, true peak −1.5 dBTP), 48 kHz, preset channels and bitrate, `bitexact` muxing. `AUDIO_FORMAT` switches Opus/WebM ↔ AAC/.m4a (P9 decides). Out: `audio/<category>/<name>.<ext>` |

Self-made: `mdl/electric-pole-01` (`scripts/blender/electric-pole.py`: tapered PCC pole, steel crossarm and braces, porcelain pin insulators; `--height`, `--arm`, `--pins`) is 592 tris in one mesh with three materials and no textures, 10 KB after meshopt. A `prop-lod` chain doesn't reduce it: every flat-shaded face has its own normals, so all edges are seams the simplifier keeps. LOD chains suit smooth-shaded or scanned meshes; small hard-edged props use `prop`.

Measured on the P3.3 samples (1K): ETC1S albedo 200 KB, ETC1S ORM 147 KB, UASTC normal 1.3 MB (a leafy, noise-like normal map barely compresses; RDO only gained ~1 %); the oil drum glb 1.2 MB with three 1K textures. A `prop-lod` chain on it gave 1473/736/716 tris for +22 KB. Audio: a test tone landed at −18.1 LUFS (target −18) in both formats.

Outputs besides the assets: `src/generated/assets.ts` (`ASSETS`: per id `type`, `group`, `bytes`, `gpuBytes`, and `maps` + `sizeM` for textures, `url` + `lodTris` for models, `url` for HDRIs, `url` + `loop` for audio; `AssetId`) and `public/credits.json`.

### 4.2 Voice lines (P15.8, ADR-0009)
The script is data: `src/content/audio/script/` (each line's id, speaker, Hindi as spoken, English subtitle, direction, Eleven v4 audio tags, radio flag) and the casting table `src/content/audio/voices.ts` (speaker → Voice Library voice, `eleven_v4`, settings). `docs/VOICE_SCRIPT.md` is rendered from both (`node scripts/audio/vo-doc.ts`; a unit test fails when they differ). The line `line:<slug>` ships as the asset `vo/<slug>` (unnumbered: the schema allows it for `source: elevenlabs` only, with `sourceId` the line id).
- **`pnpm vo:generate [--only line:a,…] [--dry-run] [--force] [--env-file <path>] [--audition]`** calls ElevenLabs text-to-speech (`language_code: hi`, a seed per line, `mp3_44100_128`: the Starter plan refuses 192 kbps) into `assets-src/vo/<slug>.mp3` (gitignored). `assets/vo-cache.json` (committed; no audio) keys each take by a sha256 of its text and tags, voice id, settings, model and language, so an unchanged line costs nothing; a line generated in another checkout is reported `shipped` and its committed recording stands. `--dry-run` prints each line's character cost, the total and the quota left (`GET /v1/user/subscription`); a real run refuses when the quota doesn't cover it or the plan isn't paid up (status not `active`, or an open invoice). The key is read from the env file only when a request is needed, travels only in the `xi-api-key` header and is never printed. `--audition` writes one clip per speaker to `assets-src/vo/auditions/` for the casting approval (MANUAL_SETUP M15.1); auditions never ship.
- **Owner recordings:** a file at `assets-src/vo/<slug>.(wav|mp3|ogg|flac)` that isn't the cached take replaces the line's generation and is never overwritten; its manifest entry is credited `license: Own`, "Recorded by the owner".
- **`pnpm vo:process [--only …] [--force] [--no-build]`** trims leading and trailing silence (ffmpeg `silenceremove` at −50 dB, keeping 80 ms before and 250 ms after) to a bit-exact mono 48 kHz WAV in `assets-src/vo/<slug>/`, writes the line's manifest entry (`source: elevenlabs`, `preset: vo`, group `world-core`, `dev` for the `line:sample-*` lines; edited in place, every other byte of the manifest untouched), then runs `pnpm assets:build --only vo/…`. Loudness is the build's `vo` preset: two-pass loudnorm to **−16 LUFS**, −1.5 dBTP, mono Opus 80 kbps in WebM, as ASSETS §4 sets. **No baked radio variant:** the game's AM chain is live DSP, so one clean recording serves both. A run with nothing new changes no file.
- **Fresh checkouts:** raw takes aren't in git and regenerating costs quota, so `pnpm assets:build` keeps a voice line's committed recording when its source isn't on disk (and asks for `vo:generate`/`vo:process` only when neither exists).
- **Quota (2026-11-14):** the 237 lines are 11,611 characters; the 13 auditions 690. Creator plan: 131k a month.
- **Shipped (2026-12-04, the casting approved):** all 242 script lines generated (11,897 characters requested, 4,674 counted by the account) and built: 1,152 s of speech, 13 MB of Opus (80 kbps mono) in `world-core`, which is now 41.8 MB of the 60 MB initial download. Decoded, every line at once would be ~220 MB, so the voice system decodes a recording on first play and releases the least recently played past `AUDIO_TUNING.voice.keepS` (300 s, ~55 MB). The fixed-time schedules (sequences, broadcasts, riddle goads) were retimed to the recordings: no two lines overlap and no line outlasts its scene.

## 5. Budgets
| Asset | Budget |
|---|---|
| Tree (LOD0 / LOD1 / impostor) | ≤ 8k / ≤ 2k tris / 1 quad (atlas ≤ 1K) |
| Bush / rock / small prop | ≤ 1.5k / ≤ 1k / ≤ 3k tris |
| Building kit piece | ≤ 500 tris; a full building shell ≤ 20k |
| Creature | ≤ 25k tris, ≤ 60 bones, 2K texture set |
| Texture memory per tier | PRD §6.1 |
| Initial download before play | ≤ 60 MB |
| Total shipped `public/assets` | ≤ 400 MB (GitHub-friendly: no single file > 50 MB) |

Measured (P10.7): the generated period props are 108–2,052 triangles each (the bicycle's spoked wheels and the charpai's rope weave are the most), hand-held items (phone, radio, lantern, kettle, glasses, stove) stay ≤ 800, and a prop costs 4–28 KB.

## 6. Layout and naming
```
public/assets/
  models/<category>/<id>.glb          # e.g. models/props/charpai-01.glb
  textures/<id>/{albedo,normal,orm}.ktx2
  hdri/<id>.ktx2
  audio/<category>/<id>.<ext>         # sfx/, amb/, vo/, music/
  fonts/<id>/<subset>.woff2           # e.g. fonts/mukta-bold-01/devanagari.woff2
```
IDs: `<type-prefix>/<kebab-name>-NN`, e.g. `tex/limewash-blue-01`, `mdl/almirah-steel-01`, `sfx/door-creak-03`, `vo/sharda-n1-004`.

**URLs carry a content hash** (P19.1b, ADR-0026): the registry's URLs are these paths plus `?v=<first 12 hex of the file's SHA-256>` (`renderRegistry`), and CSS's `url("/assets/…")` gets the same query at build time (`scripts/build/version-css-urls.ts`), so a file has one URL per version and `assets/` is served as immutable. The files keep their stable names. `pnpm build:inspect` checks every URL's hash against the file it names.

## 7. Credits
`pnpm assets:build` writes `public/credits.json` (every non-procedural entry: title, author, source URL, license). The in-game Credits screen and README credits section are generated from it. **No asset ships without a manifest entry.**

## 8. Git
- Commit only optimized outputs (`public/assets/**`), the manifest and `assets/fetch.lock.json`. `assets-src/` is gitignored (re-fetchable).
- No git-lfs: keep files small and within budget. If the repo grows past ~1 GB, revisit with an ADR.
