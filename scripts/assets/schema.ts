/**
 * The asset manifest (`assets/manifest.json`): every shipped asset's source, license and
 * processing preset (ASSETS.md §3). `pnpm assets:validate` and the unit tests run it; the fetch
 * and build scripts trust only what passes `parseManifest`.
 */
import { z } from 'zod';
import { AUDIO_PRESETS, HDRI_PRESETS, MODEL_PRESETS, TEXTURE_PRESETS } from './presets.ts';

export const ASSET_TYPES = ['texture', 'model', 'hdri', 'audio', 'font'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export const SOURCES = [
  'polyhaven',
  'ambientcg',
  'kenney',
  'quaternius',
  'url',
  'manual',
  'procedural',
  'blender',
  'elevenlabs',
  'fontsource',
] as const;
export type AssetSource = (typeof SOURCES)[number];

/**
 * Licenses we accept (ASSETS §2). `Sonniss-RF` and `Mixamo` are the documented exceptions that
 * may only ship as processed derivatives; `ElevenLabs` is the owner's commercial plan (ADR-0009);
 * `Own` is procedural or self-made content.
 */
export const LICENSES = [
  'CC0',
  'CC-BY-4.0',
  'OFL-1.1',
  'Apache-2.0',
  'Sonniss-RF',
  'Mixamo',
  'ElevenLabs',
  'Own',
] as const;
export type License = (typeof LICENSES)[number];

/** Model categories: the folder under `models/` and the ASSETS §5 triangle budget they get. */
export const MODEL_CATEGORIES = [
  'trees',
  'bushes',
  'rocks',
  'props',
  'building-kit',
  'buildings',
  'creatures',
] as const;
export type ModelCategory = (typeof MODEL_CATEGORIES)[number];

export const TEXTURE_MAPS = ['albedo', 'normal', 'orm'] as const;
export type TextureMap = (typeof TEXTURE_MAPS)[number];

/** ID prefix per type (ASSETS §6). Audio's prefix is also its category folder. */
const ID_PREFIXES: Readonly<Record<AssetType, readonly string[]>> = {
  texture: ['tex'],
  model: ['mdl'],
  hdri: ['hdri'],
  audio: ['sfx', 'amb', 'vo', 'music'],
  font: ['font'],
};

/** Which types each source can provide; `url` and `manual` can carry anything. */
const SOURCE_TYPES: Readonly<Record<AssetSource, readonly AssetType[]>> = {
  polyhaven: ['texture', 'hdri', 'model'],
  ambientcg: ['texture', 'hdri'],
  kenney: ['model', 'audio', 'texture'],
  quaternius: ['model'],
  url: ASSET_TYPES,
  manual: ASSET_TYPES,
  procedural: ['texture', 'model', 'audio'],
  blender: ['model'],
  elevenlabs: ['audio'],
  fontsource: ['font'],
};

const THIRD_PARTY_LICENSES = LICENSES.filter((l) => l !== 'Own' && l !== 'ElevenLabs');

/** Licenses each source may declare (ASSETS §2). */
const SOURCE_LICENSES: Readonly<Record<AssetSource, readonly License[]>> = {
  polyhaven: ['CC0'],
  ambientcg: ['CC0'],
  kenney: ['CC0'],
  quaternius: ['CC0'],
  url: ['CC0', 'CC-BY-4.0', 'OFL-1.1', 'Apache-2.0'],
  manual: THIRD_PARTY_LICENSES,
  procedural: ['Own'],
  blender: ['Own'],
  // A voice line (P15.8): generated with ElevenLabs, or recorded by the owner in its place.
  elevenlabs: ['ElevenLabs', 'Own'],
  fontsource: ['OFL-1.1', 'Apache-2.0'],
};

/** Script subsets a font can ship (Fontsource's names; each is its own woff2 and unicode range). */
export const FONT_SUBSETS = ['latin', 'latin-ext', 'devanagari'] as const;
export type FontSubset = (typeof FONT_SUBSETS)[number];

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID = /^([a-z]+)\/([a-z0-9]+(?:-[a-z0-9]+)*-\d{2,})$/;
/**
 * A voice line from the VO pipeline (P15.8): `vo/<slug>` for the script's `line:<slug>`, unnumbered,
 * so the game finds a line's recording from its id (`docs/VOICE_SCRIPT.md`).
 */
const VO_LINE_ID = /^(vo)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const LINE_KEY = /^line:([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** An id's prefix and name, numbered (`tex/forest-floor-01`) or a voice line (`vo/n1-riddle`). */
function idParts(id: string): { prefix: string; name: string } | undefined {
  const m = ID.exec(id) ?? VO_LINE_ID.exec(id);
  return m?.[1] === undefined || m[2] === undefined ? undefined : { prefix: m[1], name: m[2] };
}
/** `boot`, `title`, `world-core` and one group per POI (ARCHITECTURE §18); `dev` is viewer-only. */
const GROUP = /^(boot|title|world-core|dev|poi-[a-z0-9]+(?:-[a-z0-9]+)*)$/;

function keysOf<T extends Record<string, unknown>>(
  o: T,
): [keyof T & string, ...(keyof T & string)[]] {
  // Object.keys loses the key type; every preset table is non-empty by construction.
  return Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
}

const base = {
  /** `<type-prefix>/<kebab-name>-NN`, e.g. `tex/limewash-blue-01` (ASSETS §6); voice lines `vo/<slug>`. */
  id: z
    .string()
    .refine((id) => ID.test(id) || VO_LINE_ID.test(id), 'id must be <prefix>/<kebab-name>-NN'),
  /** Human title for the credits ledger. */
  title: z.string().min(1),
  source: z.enum(SOURCES),
  /** Provider asset ID (polyhaven, ambientcg), the VO line key (elevenlabs) or package (fontsource). */
  sourceId: z.string().min(1).optional(),
  /** Direct download URL (kenney, quaternius, url): a file or a zip. */
  url: z.url({ protocol: /^https$/ }).optional(),
  /**
   * Several direct downloads instead of `url` (P13.5): plain files, each kept by its file name,
   * e.g. a glTF with its `.bin` and textures, or the parts a `script` composes.
   */
  urls: z
    .array(z.url({ protocol: /^https$/ }))
    .min(1)
    .optional(),
  /** Paths inside a downloaded zip to keep (default: all of it). */
  files: z.array(z.string().min(1)).min(1).optional(),
  /** Human-facing page for the credits; derived for polyhaven and ambientcg when omitted. */
  sourceUrl: z.url({ protocol: /^https$/ }).optional(),
  /** Owner-downloaded files (login-gated sources): the MANUAL_SETUP section and expected files. */
  manual: z
    .object({
      section: z.string().regex(/^M\d+\.\d+$/, 'section must look like M3.1'),
      files: z.array(z.string().min(1)).min(1),
    })
    .optional(),
  /**
   * Blender generator script, relative to the repo root (P3.7). On a downloaded model (kenney,
   * quaternius, url) it composes the downloads instead (P13.5): they land in `in/` and the script
   * gets `--in <dir>` and writes the entry's one glb.
   */
  script: z
    .string()
    .regex(/^scripts\/blender\/[a-z0-9-]+\.py$/)
    .optional(),
  /** Extra arguments for the Blender script (after `--out <file>`). */
  args: z.array(z.string()).optional(),
  license: z.enum(LICENSES),
  author: z.string().min(1),
  attribution: z.string().min(1),
  group: z.string().regex(GROUP, 'group must be boot, title, world-core, dev or poi-<name>'),
  notes: z.string().optional(),
};

const textureEntry = z.object({
  ...base,
  type: z.literal('texture'),
  preset: z.enum(keysOf(TEXTURE_PRESETS)),
  /** Outputs: which maps to write (ASSETS §6 `textures/<name>/<map>.ktx2`). */
  maps: z
    .array(z.enum(TEXTURE_MAPS))
    .min(1)
    .default([...TEXTURE_MAPS]),
  /** Real-world size of one tile in metres, for world-space UVs. */
  sizeM: z.number().positive().optional(),
  /**
   * Terrain layers: remove the albedo's colour variation larger than about `sigma` (a fraction of
   * the tile), keeping its detail and mean colour, so a tiled layer shows no lattice (the
   * terrain material adds large-scale variation itself). See `flattenAlbedo`.
   */
  flatten: z.object({ sigma: z.number().gt(0).max(0.5) }).optional(),
});

const modelEntry = z.object({
  ...base,
  type: z.literal('model'),
  preset: z.enum(keysOf(MODEL_PRESETS)),
  category: z.enum(MODEL_CATEGORIES),
  /**
   * Scans: simplify LOD0 to at most this many triangles first (meshopt), then build the preset's
   * LOD chain from it. Scanned rocks and wood keep their shape far below their source counts.
   */
  maxTris: z.number().int().positive().optional(),
});

const hdriEntry = z.object({
  ...base,
  type: z.literal('hdri'),
  preset: z.enum(keysOf(HDRI_PRESETS)),
});

const audioEntry = z.object({
  ...base,
  type: z.literal('audio'),
  preset: z.enum(keysOf(AUDIO_PRESETS)),
  loop: z.boolean().default(false),
  /** Only this part of the source, seconds (one sound of a recording that holds several). */
  trim: z
    .object({ fromS: z.number().nonnegative(), toS: z.number().positive() })
    .refine((t) => t.toS > t.fromS, 'trim.toS must be after trim.fromS')
    .optional(),
});

/** A web font (P5.7 signboards; P12 documents): one weight, a woff2 per script subset. */
const fontEntry = z.object({
  ...base,
  type: z.literal('font'),
  /** The CSS family the runtime registers it under. */
  family: z.string().min(1),
  /** The Fontsource package version, pinned. */
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'version must be x.y.z'),
  weight: z.number().int().min(100).max(900),
  subsets: z.array(z.enum(FONT_SUBSETS)).min(1),
});

export const assetEntrySchema = z
  .discriminatedUnion('type', [textureEntry, modelEntry, hdriEntry, audioEntry, fontEntry])
  .superRefine((e, ctx) => {
    const issue = (message: string, path: string): void => {
      ctx.addIssue({ code: 'custom', message, path: [path] });
    };
    const prefix = idParts(e.id)?.prefix;
    if (prefix !== undefined && !ID_PREFIXES[e.type].includes(prefix)) {
      issue(`a ${e.type} id starts with ${ID_PREFIXES[e.type].join('/ or ')}/`, 'id');
    }
    if (!SOURCE_TYPES[e.source].includes(e.type)) {
      issue(`source ${e.source} doesn't provide ${e.type} assets`, 'source');
    }
    if (!SOURCE_LICENSES[e.source].includes(e.license)) {
      issue(`source ${e.source} allows ${SOURCE_LICENSES[e.source].join(', ')}`, 'license');
    }
    const needs: Partial<Record<AssetSource, keyof typeof e>> = {
      polyhaven: 'sourceId',
      ambientcg: 'sourceId',
      elevenlabs: 'sourceId',
      fontsource: 'sourceId',
      kenney: 'url',
      quaternius: 'url',
      url: 'url',
      manual: 'manual',
      blender: 'script',
    };
    const field = needs[e.source];
    const downloaded = field === 'url';
    if (downloaded && e.url !== undefined && e.urls !== undefined) {
      issue('give url or urls, not both', 'urls');
    }
    if (field !== undefined && e[field] === undefined && !(downloaded && e.urls !== undefined)) {
      issue(`source ${e.source} needs ${field}`, field);
    }
    if (e.urls !== undefined && !downloaded) {
      issue(`source ${e.source} doesn't download urls`, 'urls');
    }
    if (e.script !== undefined && e.source !== 'blender' && !(downloaded && e.type === 'model')) {
      issue('a script composes downloaded models only (or generates a blender source)', 'script');
    }
    const derivesPage = e.source === 'polyhaven' || e.source === 'ambientcg';
    const selfMade = e.source === 'procedural' || e.source === 'blender';
    if (!derivesPage && !selfMade && e.sourceUrl === undefined) {
      issue(`source ${e.source} needs sourceUrl (the page credited in-game)`, 'sourceUrl');
    }
    if (e.type === 'audio' && e.source === 'elevenlabs' && !e.id.startsWith('vo/')) {
      issue('elevenlabs entries are voice lines (vo/…)', 'id');
    } else if (e.source === 'elevenlabs' && e.sourceId !== undefined) {
      // P15.8: the line key names the recording, `line:<slug>` → `vo/<slug>`.
      const slug = LINE_KEY.exec(e.sourceId)?.[1];
      if (slug === undefined)
        issue('an elevenlabs sourceId is the line id, line:<slug>', 'sourceId');
      else if (e.id !== `vo/${slug}`) issue(`a voice line's id is vo/${slug}`, 'id');
    }
    if (!ID.test(e.id) && VO_LINE_ID.test(e.id) && e.source !== 'elevenlabs') {
      issue('id must be <prefix>/<kebab-name>-NN', 'id');
    }
  });

export type AssetEntry = z.output<typeof assetEntrySchema>;

export const manifestSchema = z
  .object({
    version: z.literal(1),
    assets: z.array(assetEntrySchema),
  })
  .superRefine((m, ctx) => {
    const seen = new Set<string>();
    m.assets.forEach((a, i) => {
      if (seen.has(a.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate id ${a.id}`,
          path: ['assets', i, 'id'],
        });
      }
      seen.add(a.id);
    });
  });

export type Manifest = z.output<typeof manifestSchema>;

/** Parses and validates manifest JSON; throws a readable error listing every issue. */
export function parseManifest(json: unknown): Manifest {
  const result = manifestSchema.safeParse(json);
  if (result.success) return result.data;
  throw new Error(`Invalid asset manifest:\n${formatIssues(result.error.issues, json)}`);
}

/** One line per issue: `assets[3] tex/foo-01 › license: …`. */
export function formatIssues(issues: readonly z.core.$ZodIssue[], json: unknown): string {
  return issues
    .map((issue) => {
      const [head, index, ...rest] = issue.path;
      let where = issue.path.join('.');
      if (head === 'assets' && typeof index === 'number') {
        const id = idAt(json, index);
        where = `assets[${index}]${id ? ` ${id}` : ''}${rest.length ? ` › ${rest.join('.')}` : ''}`;
      }
      return `  ${where || '(root)'}: ${issue.message}`;
    })
    .join('\n');
}

function idAt(json: unknown, index: number): string | undefined {
  if (typeof json !== 'object' || json === null || !('assets' in json)) return undefined;
  const assets = json.assets;
  if (!Array.isArray(assets)) return undefined;
  const entry: unknown = assets[index];
  if (typeof entry !== 'object' || entry === null || !('id' in entry)) return undefined;
  return typeof entry.id === 'string' ? entry.id : undefined;
}

/** The kebab name after the prefix: `tex/forest-floor-01` → `forest-floor-01`, `vo/n1-riddle` → `n1-riddle`. */
export function assetName(id: string): string {
  const name = idParts(id)?.name;
  if (name === undefined || !KEBAB.test(name)) throw new Error(`not an asset id: ${id}`);
  return name;
}

/** The page the credits link to. */
export function creditsUrl(e: AssetEntry): string | undefined {
  if (e.sourceUrl !== undefined) return e.sourceUrl;
  if (e.source === 'polyhaven') return `https://polyhaven.com/a/${e.sourceId}`;
  if (e.source === 'ambientcg') return `https://ambientcg.com/view?id=${e.sourceId}`;
  return undefined;
}
