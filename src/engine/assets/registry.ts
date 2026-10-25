/**
 * The asset registry (ARCHITECTURE §18): a typed view over the table `pnpm assets:build` writes to
 * `src/generated/assets.ts`. The engine doesn't import the generated file (layering, §4); the game
 * passes it in, and these record types match its shape structurally.
 */

export type TextureMapName = 'albedo' | 'normal' | 'orm';

type RecordBase = {
  readonly group: string;
  /** Download size of every file of the asset. */
  readonly bytes: number;
};

/** A PBR texture set: KTX2 maps (ORM = R occlusion, G roughness, B metalness) and its tile size. */
export type TextureAssetRecord = RecordBase & {
  readonly type: 'texture';
  readonly gpuBytes: number;
  readonly maps: Readonly<Partial<Record<TextureMapName, string>>>;
  readonly sizeM?: number;
};

/** A meshopt + KTX2 glb; with a LOD chain its scene holds `LOD0…n` sibling nodes. */
export type ModelAssetRecord = RecordBase & {
  readonly type: 'model';
  readonly gpuBytes: number;
  readonly url: string;
  readonly lodTris: readonly number[];
};

/** An equirect RGBA16F KTX2 environment for PMREM. */
export type HdriAssetRecord = RecordBase & {
  readonly type: 'hdri';
  readonly gpuBytes: number;
  readonly url: string;
};

export type AudioAssetRecord = RecordBase & {
  readonly type: 'audio';
  readonly url: string;
  readonly loop: boolean;
};

/** A web font weight: one woff2 face per script subset, each with the characters it covers. */
export type FontAssetRecord = RecordBase & {
  readonly type: 'font';
  readonly family: string;
  readonly weight: number;
  readonly faces: readonly { readonly url: string; readonly unicodeRange: string }[];
};

export type AssetRecord =
  | TextureAssetRecord
  | ModelAssetRecord
  | HdriAssetRecord
  | AudioAssetRecord
  | FontAssetRecord;
export type AssetTable = Readonly<Record<string, AssetRecord>>;

export type AssetRegistry<Id extends string = string> = {
  readonly ids: readonly Id[];
  has: (id: string) => id is Id;
  get: (id: Id) => AssetRecord;
  /** An absolute-from-site-root URL for a path the build wrote (`assets/…`). */
  url: (path: string) => string;
  /** Ids in a preload group, sorted. */
  group: (name: string) => Id[];
  groups: () => string[];
};

/**
 * @param table the generated `ASSETS` table.
 * @param baseUrl the site base (`import.meta.env.BASE_URL`), e.g. `/` or `/dead-signal/`.
 */
export function createAssetRegistry<Id extends string>(
  table: Readonly<Record<Id, AssetRecord>>,
  baseUrl: string,
): AssetRegistry<Id> {
  const ids = (Object.keys(table) as Id[]).sort(); // Object.keys loses the key type
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const has = (id: string): id is Id => Object.hasOwn(table, id);
  return {
    ids,
    has,
    get: (id) => table[id],
    url: (path) => `${base}${path.replace(/^\/+/, '')}`,
    group: (name) => ids.filter((id) => table[id].group === name),
    groups: () => [...new Set(ids.map((id) => table[id].group))].sort(),
  };
}
