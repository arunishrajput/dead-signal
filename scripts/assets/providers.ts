/**
 * Provider planners: turn a manifest entry (plus the provider's API answer) into the list of files
 * to download into `assets-src/<id>/`. Pure, so they're tested against recorded API fixtures.
 *
 * Local names are provider-neutral so the build never needs provider knowledge:
 * textures → `albedo|normal|arm|ao|rough|metal.<ext>` (`arm` = AO/rough/metal packed like glTF ORM),
 * HDRIs → `hdri.exr`, Poly Haven models keep the glTF's relative paths.
 */
import { z } from 'zod';
import { HDRI_PRESETS, MODEL_PRESETS, TEXTURE_PRESETS } from './presets.ts';
import type { AssetEntry } from './schema.ts';

export type FilePlan = {
  /** Path under `assets-src/<id>/` (for a zip: where its members are extracted). */
  readonly path: string;
  readonly url: string;
  /** Checksum the provider publishes, verified after download. */
  readonly md5?: string;
  /** For zips: which members to keep, and their local names (default: every member, same path). */
  readonly unzip?: { readonly pick: (member: string) => string | undefined };
};

export const POLYHAVEN_API = 'https://api.polyhaven.com';
export const AMBIENTCG_API = 'https://ambientcg.com/api/v2';

/** The smallest published resolution key (`1k`, `2k`, …) that is at least `px` wide. */
export function resolutionKey(px: number, available: readonly string[]): string {
  const sizes = available
    .map((k) => ({ k, px: Number.parseInt(k, 10) * 1024 }))
    .filter((s) => /^\d+k$/.test(s.k))
    .sort((a, b) => a.px - b.px);
  const pick = sizes.find((s) => s.px >= px) ?? sizes.at(-1);
  if (pick === undefined) throw new Error(`no resolutions to choose from (wanted ${px}px)`);
  return pick.k;
}

/** The px the fetched source must reach for this entry's preset. */
export function sourcePx(e: AssetEntry): number {
  switch (e.type) {
    case 'texture':
      return TEXTURE_PRESETS[e.preset].sizePx;
    case 'model':
      return MODEL_PRESETS[e.preset].textureSizePx;
    case 'hdri':
      return HDRI_PRESETS[e.preset].widthPx;
    case 'audio':
    case 'font':
      return 0;
  }
}

// --- Poly Haven -----------------------------------------------------------------------------
// GET /files/<id>: { <map>: { <res>: { <format>: { url, md5, size, include? } } } }

const phFile = z.object({
  url: z.url(),
  md5: z.string(),
  size: z.number(),
  include: z.record(z.string(), z.object({ url: z.url(), md5: z.string() })).optional(),
});
/** One map: resolution → format → file. Listings also hold flat entries (e.g. HDRI `tonemapped`). */
const phMap = z.record(z.string(), z.record(z.string(), phFile));
const phFiles = z.record(z.string(), z.unknown());
type PhFile = z.infer<typeof phFile>;
type PhFiles = z.infer<typeof phFiles>;

export function polyhavenFilesUrl(e: AssetEntry): string {
  return `${POLYHAVEN_API}/files/${e.sourceId}`;
}

/** One map at the right resolution, preferring lossless PNG over JPG for textures. */
function phPick(
  files: PhFiles,
  map: string,
  px: number,
  formats: readonly string[],
): PhFile | undefined {
  const parsed = phMap.safeParse(files[map]);
  if (!parsed.success) return undefined;
  const byRes = parsed.data;
  const res = byRes[resolutionKey(px, Object.keys(byRes))];
  if (res === undefined) return undefined;
  for (const f of formats) {
    const file = res[f];
    if (file !== undefined) return file;
  }
  return undefined;
}

function extOf(url: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname);
  if (m?.[1] === undefined) throw new Error(`no file extension in ${url}`);
  return m[1].toLowerCase();
}

export function planPolyhaven(e: AssetEntry, json: unknown): FilePlan[] {
  const files = phFiles.parse(json);
  const px = sourcePx(e);
  const one = (path: string, f: PhFile): FilePlan => ({ path, url: f.url, md5: f.md5 });
  const need = (map: string, f: PhFile | undefined): PhFile => {
    if (f === undefined) throw new Error(`${e.id}: Poly Haven ${e.sourceId} has no ${map} map`);
    return f;
  };

  if (e.type === 'texture') {
    const tex = ['png', 'jpg'];
    const plans: FilePlan[] = [];
    if (e.maps.includes('albedo')) {
      const f = need('Diffuse', phPick(files, 'Diffuse', px, tex));
      plans.push(one(`albedo.${extOf(f.url)}`, f));
    }
    if (e.maps.includes('normal')) {
      const f = need('nor_gl', phPick(files, 'nor_gl', px, tex));
      plans.push(one(`normal.${extOf(f.url)}`, f));
    }
    if (e.maps.includes('orm')) {
      const arm = phPick(files, 'arm', px, tex);
      if (arm !== undefined) {
        plans.push(one(`arm.${extOf(arm.url)}`, arm));
      } else {
        // No packed map: fetch the parts; the build packs them (AO defaults to 1, metal to 0).
        const rough = need('Rough', phPick(files, 'Rough', px, tex));
        plans.push(one(`rough.${extOf(rough.url)}`, rough));
        for (const [map, name] of [
          ['AO', 'ao'],
          ['Metal', 'metal'],
        ] as const) {
          const f = phPick(files, map, px, tex);
          if (f !== undefined) plans.push(one(`${name}.${extOf(f.url)}`, f));
        }
      }
    }
    return plans;
  }

  if (e.type === 'hdri') {
    const f = need('hdri', phPick(files, 'hdri', px, ['exr']));
    return [one('hdri.exr', f)];
  }

  if (e.type === 'model') {
    const f = need('gltf', phPick(files, 'gltf', px, ['gltf']));
    const name = new URL(f.url).pathname.split('/').at(-1) ?? 'model.gltf';
    const include = Object.entries(f.include ?? {}).sort(([a], [b]) => a.localeCompare(b));
    return [
      one(name, f),
      ...include.map(([path, inc]) => ({ path: safeRelative(path), url: inc.url, md5: inc.md5 })),
    ];
  }

  throw new Error(`${e.id}: Poly Haven doesn't provide ${e.type}`);
}

// --- ambientCG ------------------------------------------------------------------------------
// GET /full_json?id=<id>&include=downloadData:
// foundAssets[0].downloadFolders.default.downloadFiletypeCategories.zip.downloads[]:
// { attribute: "1K-JPG" | "1K-PNG" | "2K-JPG" | …, downloadLink, fileName, size }

const acgDownload = z.object({
  attribute: z.string(),
  downloadLink: z.url(),
  fileName: z.string(),
});
const acgJson = z.object({
  foundAssets: z
    .array(
      z.object({
        assetId: z.string(),
        downloadFolders: z.object({
          default: z.object({
            downloadFiletypeCategories: z.object({
              zip: z.object({ downloads: z.array(acgDownload) }),
            }),
          }),
        }),
      }),
    )
    .min(1),
});

export function ambientcgUrl(e: AssetEntry): string {
  return `${AMBIENTCG_API}/full_json?id=${encodeURIComponent(e.sourceId ?? '')}&include=downloadData`;
}

/** ambientCG map suffixes → local names. NormalDX is skipped (three uses OpenGL-style normals). */
const ACG_MAPS: Readonly<Record<string, string>> = {
  Color: 'albedo',
  NormalGL: 'normal',
  AmbientOcclusion: 'ao',
  Roughness: 'rough',
  Metalness: 'metal',
};

/** Picks texture maps out of an ambientCG zip by their `_<Map>.<ext>` suffix. */
export function ambientcgMember(member: string, maps: readonly string[]): string | undefined {
  const m = /_([A-Za-z]+)\.(jpg|png)$/.exec(member);
  if (m?.[1] === undefined || m[2] === undefined) return undefined;
  const local = ACG_MAPS[m[1]];
  if (local === undefined) return undefined;
  const wanted =
    (local === 'albedo' && maps.includes('albedo')) ||
    (local === 'normal' && maps.includes('normal')) ||
    (['ao', 'rough', 'metal'].includes(local) && maps.includes('orm'));
  return wanted ? `${local}.${m[2]}` : undefined;
}

export function planAmbientcg(e: AssetEntry, json: unknown): FilePlan[] {
  if (e.type !== 'texture') throw new Error(`${e.id}: only ambientCG textures are supported yet`);
  const asset = acgJson.parse(json).foundAssets[0];
  if (asset === undefined) throw new Error(`${e.id}: ambientCG has no asset ${e.sourceId}`);
  const downloads = asset.downloadFolders.default.downloadFiletypeCategories.zip.downloads;
  // Attributes look like "1K-PNG"; prefer PNG at the chosen resolution, then JPG.
  const res = resolutionKey(sourcePx(e), [
    ...new Set(downloads.map((d) => d.attribute.split('-')[0]?.toLowerCase() ?? '')),
  ]).toUpperCase();
  const d =
    downloads.find((x) => x.attribute === `${res}-PNG`) ??
    downloads.find((x) => x.attribute === `${res}-JPG`);
  if (d === undefined) throw new Error(`${e.id}: ambientCG ${e.sourceId} has no ${res} zip`);
  const maps = e.maps;
  return [{ path: '.', url: d.downloadLink, unzip: { pick: (m) => ambientcgMember(m, maps) } }];
}

// --- direct downloads (kenney, quaternius, url) ---------------------------------------------

export function planDirect(e: AssetEntry): FilePlan[] {
  // A composed model's downloads are its script's inputs, kept apart from the glb it writes.
  const into = (path: string): string =>
    e.script === undefined ? path : `${COMPOSE_INPUTS}/${path}`;
  if (e.urls !== undefined) {
    const plans = e.urls.map((url) => {
      const name = fileName(url);
      if (/\.zip$/i.test(name)) throw new Error(`${e.id}: urls are plain files, not zips (${url})`);
      return { path: into(safeRelative(name)), url };
    });
    const seen = new Set<string>();
    for (const p of plans) {
      if (seen.has(p.path)) throw new Error(`${e.id}: two urls save as ${p.path}`);
      seen.add(p.path);
    }
    return plans;
  }
  const url = e.url;
  if (url === undefined) throw new Error(`${e.id}: no url`);
  const name = fileName(url);
  if (!/\.zip$/i.test(name)) return [{ path: into(safeRelative(name)), url }];
  const keep = e.files === undefined ? undefined : new Set(e.files);
  const pick = (m: string): string | undefined =>
    keep === undefined || keep.has(m) ? into(safeRelative(m)) : undefined;
  return [{ path: '.', url, unzip: { pick } }];
}

/** Where a composed model's downloads go under its source folder (P13.5). */
export const COMPOSE_INPUTS = 'in';

function fileName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.split('/').at(-1) ?? '');
}

// --- Fontsource (fonts from Google Fonts, OFL, as npm packages on jsDelivr) -------------------
// <pkg>@<version>/<weight>.css lists one @font-face per subset; files/<pkg>-<subset>-<weight>-normal.woff2.

export const FONTSOURCE_CDN = 'https://cdn.jsdelivr.net/npm/@fontsource';

/** The weight's CSS (`font.css`, for the subsets' unicode ranges) and a woff2 per subset. */
export function planFontsource(e: AssetEntry): FilePlan[] {
  if (e.type !== 'font' || e.sourceId === undefined) throw new Error(`${e.id}: not a font`);
  const root = `${FONTSOURCE_CDN}/${e.sourceId}@${e.version}`;
  return [
    { path: 'font.css', url: `${root}/${e.weight}.css` },
    ...e.subsets.map((subset) => ({
      path: `${subset}.woff2`,
      url: `${root}/files/${e.sourceId}-${subset}-${e.weight}-normal.woff2`,
    })),
  ];
}

/** Each subset's `unicode-range` from a Fontsource weight CSS (keyed by the subset's comment). */
export function fontRanges(css: string): Record<string, string> {
  const ranges: Record<string, string> = {};
  const block = /\/\*\s*[a-z0-9]+-([a-z-]+?)-\d{3}-normal\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  for (const m of css.matchAll(block)) {
    const range = /unicode-range:\s*([^;]+);/.exec(m[2] ?? '')?.[1]?.trim();
    if (m[1] !== undefined && range !== undefined) ranges[m[1]] = range;
  }
  return ranges;
}

/** Rejects absolute paths and `..` so a hostile zip or API answer can't write outside its folder. */
export function safeRelative(path: string): string {
  const parts = path.split(/[\\/]+/).filter((p) => p !== '' && p !== '.');
  if (path.startsWith('/') || /^[a-z]:/i.test(path) || parts.includes('..') || parts.length === 0) {
    throw new Error(`unsafe path in download: ${path}`);
  }
  return parts.join('/');
}
