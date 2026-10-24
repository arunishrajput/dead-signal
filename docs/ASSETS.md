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
- **Manual** entries (`source: "manual"`) are files the owner downloads (login-gated sources). Fetch checks `assets-src/manual/<id>/…` and prints the MANUAL_SETUP section if they're missing.
- **Build** is deterministic: the same inputs give the same outputs. It reports sizes and enforces budgets (§5).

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
| **Google Fonts** | Fonts (Noto Sans Devanagari, Mukta, Kalam, Special Elite, …) | OFL / Apache 2.0 | Scripted | Self-hosted woff2 |
| **ElevenLabs** (elevenlabs.io), model `eleven_v4` | Voice lines (VO) | Commercial licence on the owner's paid plan (Creator) | API, scripted (`scripts/audio/generate-vo.ts`; key in `.env.local`) | ADR-0009. Voice Library / Voice Design voices only; no cloning of real people. Manifest `source: elevenlabs` |
| **Procedural / self-made** | Geometry, textures (TSL), audio (worklets), Blender-script outputs | Ours | — | Listed as `source: procedural` or `blender` |

**Not allowed:** NC (non-commercial), ND, "free for personal use", unknown licenses, ripped game or film assets, real brand logos or trademarks, likenesses of real people, AI-generated content that imitates real brands or people. CC-BY-SA only after asking the owner (its share-alike terms carry over to derivatives).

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
| `id` | `<prefix>/<kebab-name>-NN` (§6); the prefix must match `type`: `tex`, `mdl`, `hdri`, audio `sfx`/`amb`/`vo`/`music` |
| `type` | `texture` · `model` · `hdri` · `audio` (fonts join when P12 needs them) |
| `source` | `polyhaven` · `ambientcg` · `kenney` · `quaternius` · `url` · `manual` · `procedural` · `blender` · `elevenlabs`; each source allows only some types and licenses (§2) |
| `sourceId` | Provider ID; required for `polyhaven`, `ambientcg`, `elevenlabs` (the VO line key) |
| `url` | https download (file or zip); required for `kenney`, `quaternius`, `url`. `files` lists the zip members to keep |
| `sourceUrl` | https page credited in-game; derived for `polyhaven`/`ambientcg`, required for other third-party sources |
| `manual` | `{ section: "M3.1", files: [...] }`: required for `manual`; the section must exist in MANUAL_SETUP |
| `script` | `scripts/blender/<name>.py`; required for `blender` |
| `license` | `CC0` · `CC-BY-4.0` · `OFL-1.1` · `Apache-2.0` · `Sonniss-RF` · `Mixamo` · `ElevenLabs` · `Own` (procedural and blender only) |
| `title`, `author`, `attribution` | Credits ledger text (§7) |
| `preset` | A key of the type's table in `scripts/assets/presets.ts` (§4) |
| `group` | `boot` · `title` · `world-core` · `dev` (viewer only) · `poi-<name>` (ARCHITECTURE §18) |
| type-specific | texture: `maps` (outputs; default `albedo`, `normal`, `orm`), `sizeM` (tile size in metres) · model: `category` (`trees`, `bushes`, `rocks`, `props`, `building-kit`, `buildings`, `creatures`: the output folder and its §5 budget) · audio: `loop` |

## 4. Formats and processing presets
| Type | Runtime format | Preset notes |
|---|---|---|
| Albedo / ORM textures | KTX2 **ETC1S** (Basis) with mipmaps | 1K default; 2K hero; 512 far/minor |
| Normal maps / hero textures | KTX2 **UASTC** + zstd | Normals at 1K |
| Models | glb + **meshopt** (EXT_meshopt_compression), textures KTX2 | dedup, prune, weld, quantize; LOD chain via simplify |
| HDRIs | Reduced-size KTX2 (or EXR) for PMREM | ≤ 2K, night and dusk only |
| Audio | **To be decided in P9** after a cross-browser `decodeAudioData` test. Default plan: Opus in WebM; fallback AAC (.m4a) if Safari fails | SFX mono 96 kbps; ambience stereo 128 kbps; VO mono 64–96 kbps; loudness SFX −18 LUFS, ambience −23, VO −16 (pre-radio-DSP) |
| Fonts | woff2, subset (Latin + Devanagari) | |

Tools: `@gltf-transform/cli` / API, **toktx** (KTX-Software, official `.pkg` from GitHub releases; see MANUAL_SETUP M0.2), **ffmpeg**, optional **Blender** headless (`/Applications/Blender.app/Contents/MacOS/Blender -b -P script.py -- args`).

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

## 6. Layout and naming
```
public/assets/
  models/<category>/<id>.glb          # e.g. models/props/charpai-01.glb
  textures/<id>/{albedo,normal,orm}.ktx2
  hdri/<id>.ktx2
  audio/<category>/<id>.<ext>         # sfx/, amb/, vo/, music/
  fonts/<family>-<weight>.woff2
public/basis/                         # KTX2 transcoder
```
IDs: `<type-prefix>/<kebab-name>-NN`, e.g. `tex/limewash-blue-01`, `mdl/almirah-steel-01`, `sfx/door-creak-03`, `vo/sharda-n1-004`.

## 7. Credits
`pnpm assets:build` writes `public/credits.json` (every non-procedural entry: title, author, source URL, license). The in-game Credits screen and README credits section are generated from it. **No asset ships without a manifest entry.**

## 8. Git
- Commit only optimized outputs (`public/assets/**`), the manifest and `assets/fetch.lock.json`. `assets-src/` is gitignored (re-fetchable).
- No git-lfs: keep files small and within budget. If the repo grows past ~1 GB, revisit with an ADR.
