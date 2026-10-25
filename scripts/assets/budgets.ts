/**
 * Build records (what `assets:build` produced per entry) and the budget checks of ASSETS.md §5 and
 * PRD §6.1 that run on them. Change those tables and this file together.
 */
import type { ModelCategory, TextureMap } from './schema.ts';

const MB = 1024 * 1024;

/** Triangles per LOD level (ASSETS §5); levels past the list use its last value. */
export const MODEL_TRI_BUDGETS: Readonly<Record<ModelCategory, readonly number[]>> = {
  trees: [8000, 2000],
  bushes: [1500],
  rocks: [1000],
  props: [3000],
  'building-kit': [500],
  buildings: [20_000],
  creatures: [25_000],
};
export const CREATURE_MAX_BONES = 60;
export const MAX_FILE_BYTES = 50 * MB;
export const MAX_TOTAL_BYTES = 400 * MB;
/** `boot`, `title` and `world-core` download before play (ASSETS §5: ≤ 60 MB). */
export const INITIAL_GROUPS: readonly string[] = ['boot', 'title', 'world-core'];
export const MAX_INITIAL_BYTES = 60 * MB;
/** GPU texture memory per tier (PRD §6.1): always-loaded textures should fit Low, must fit High. */
export const TEXTURE_MEMORY_LOW = 256 * MB;
export const TEXTURE_MEMORY_HIGH = 768 * MB;

/**
 * Estimated GPU bytes of a texture: KTX2 Basis transcodes to a 1-byte-per-pixel block format on
 * desktop (BC7/ASTC 4×4); a full mip chain adds a third.
 */
export function estimateGpuBytes(
  width: number,
  height: number,
  bytesPerPixel = 1,
  mips = true,
): number {
  return Math.round(width * height * bytesPerPixel * (mips ? 4 / 3 : 1));
}

export type OutputFile = {
  /** Relative to `public/`, as the runtime fetches it (`assets/…`). */
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
};

type RecordBase = {
  readonly id: string;
  readonly group: string;
  readonly files: readonly OutputFile[];
  readonly gpuBytes: number;
};

export type BuildRecord =
  | (RecordBase & {
      readonly type: 'texture';
      readonly maps: Readonly<Partial<Record<TextureMap, string>>>;
      readonly widthPx: number;
      readonly heightPx: number;
      readonly sizeM?: number;
    })
  | (RecordBase & {
      readonly type: 'model';
      readonly category: ModelCategory;
      readonly url: string;
      readonly lodTris: readonly number[];
      readonly bones: number;
    })
  | (RecordBase & {
      readonly type: 'hdri';
      readonly url: string;
      readonly widthPx: number;
      readonly heightPx: number;
    })
  | (RecordBase & { readonly type: 'audio'; readonly url: string; readonly loop: boolean })
  | (RecordBase & {
      readonly type: 'font';
      readonly family: string;
      readonly weight: number;
      /** One face per subset: its woff2 and the characters it covers. */
      readonly faces: readonly { readonly url: string; readonly unicodeRange: string }[];
    });

export const recordBytes = (r: BuildRecord): number => r.files.reduce((n, f) => n + f.bytes, 0);

export type BudgetResult = { readonly errors: string[]; readonly warnings: string[] };

const mb = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;

/**
 * Checks every budget. `extraFiles` are shipped files outside the records (none yet; fonts later),
 * counted in the totals and the initial download.
 */
export function checkBudgets(
  records: readonly BuildRecord[],
  extraFiles: readonly OutputFile[] = [],
): BudgetResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const r of records) {
    if (r.type === 'model') {
      const budget = MODEL_TRI_BUDGETS[r.category];
      r.lodTris.forEach((tris, i) => {
        const max = budget[Math.min(i, budget.length - 1)] ?? 0;
        if (tris > max)
          errors.push(`${r.id}: LOD${i} has ${tris} tris (${r.category} budget ${max})`);
      });
      if (r.category === 'creatures' && r.bones > CREATURE_MAX_BONES) {
        errors.push(`${r.id}: ${r.bones} bones (creature budget ${CREATURE_MAX_BONES})`);
      }
    }
  }

  const all = [...records.flatMap((r) => r.files), ...extraFiles];
  for (const f of all) {
    if (f.bytes > MAX_FILE_BYTES)
      errors.push(`${f.path}: ${mb(f.bytes)} (no file over ${mb(MAX_FILE_BYTES)})`);
  }
  const total = all.reduce((n, f) => n + f.bytes, 0);
  if (total > MAX_TOTAL_BYTES) errors.push(`total ${mb(total)} (budget ${mb(MAX_TOTAL_BYTES)})`);

  const initialRecords = records.filter((r) => INITIAL_GROUPS.includes(r.group));
  const initial =
    initialRecords.reduce((n, r) => n + recordBytes(r), 0) +
    extraFiles.reduce((n, f) => n + f.bytes, 0);
  if (initial > MAX_INITIAL_BYTES) {
    errors.push(`initial download ${mb(initial)} (budget ${mb(MAX_INITIAL_BYTES)})`);
  }

  const gpu = initialRecords.reduce((n, r) => n + r.gpuBytes, 0);
  if (gpu > TEXTURE_MEMORY_HIGH) {
    errors.push(
      `always-loaded textures need ~${mb(gpu)} of GPU memory (High ${mb(TEXTURE_MEMORY_HIGH)})`,
    );
  } else if (gpu > TEXTURE_MEMORY_LOW) {
    warnings.push(
      `always-loaded textures need ~${mb(gpu)} of GPU memory (Low ${mb(TEXTURE_MEMORY_LOW)})`,
    );
  }
  return { errors, warnings };
}

/** The size report `assets:build` prints. */
export function formatReport(
  records: readonly BuildRecord[],
  extraFiles: readonly OutputFile[] = [],
): string {
  const rows = [...records]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => {
      const detail =
        r.type === 'model'
          ? `${r.lodTris.join('/')} tris`
          : r.type === 'texture' || r.type === 'hdri'
            ? `${r.widthPx}×${r.heightPx}`
            : '';
      return [r.id, r.group, mb(recordBytes(r)), mb(r.gpuBytes), detail];
    });
  for (const f of extraFiles) rows.push([f.path, '(runtime)', mb(f.bytes), '', '']);
  const head = ['asset', 'group', 'size', 'gpu', 'detail'];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (cells: readonly string[]): string =>
    cells
      .map((c, i) => c.padEnd(widths[i] ?? 0))
      .join('  ')
      .trimEnd();

  const groups = new Map<string, number>();
  for (const r of records) groups.set(r.group, (groups.get(r.group) ?? 0) + recordBytes(r));
  const total =
    records.reduce((n, r) => n + recordBytes(r), 0) + extraFiles.reduce((n, f) => n + f.bytes, 0);
  const byGroup = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([g, b]) => `${g} ${mb(b)}`)
    .join(' · ');
  return [line(head), ...rows.map(line), '', `total ${mb(total)} · ${byGroup}`].join('\n');
}
