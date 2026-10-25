/**
 * `pnpm world:preview [--seed <n>] [--size <px>] [--out <file.png>] [--ground <file.png>]`:
 * renders the world's terrain (ARCHITECTURE §10.3) for review: shaded relief with a height tint,
 * 20 m contours, the chunk grid, the playable edge, roads, the river and POI pads with labels.
 * Prints cut/fill at each POI, road grades and the sampling speed. `--ground` also writes the
 * splat weights (grass green, forest floor dark green, mud brown, gravel grey).
 *
 * The world code lives in `src/` (aliases, extensionless imports), so it is loaded through Vite's
 * module runner with the project's config: the same modules the game and the workers run.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { runnerImport } from 'vite';
import viteConfig from '../../vite.config.ts';

type Vec2 = readonly [number, number];
type Polyline = { readonly x: Float64Array; readonly z: Float64Array; readonly count: number };
type Terrain = {
  height(x: number, z: number): number;
  naturalHeight(x: number, z: number): number;
  sample(x: number, z: number, out: { height: number; ground: Float64Array }): unknown;
  readonly padHeights: readonly number[];
  readonly roads: readonly { readonly line: Polyline; readonly heights: Float64Array }[];
};
type Layout = {
  readonly seed: number;
  readonly halfExtentM: number;
  readonly playableHalfExtentM: number;
  readonly chunkSizeM: number;
  readonly pois: readonly {
    readonly id: string;
    readonly name: string;
    readonly position: Vec2;
    readonly pad?: { readonly heightM?: number; readonly radiusM: number };
  }[];
  readonly roads: readonly { readonly id: string }[];
  readonly river: { readonly points: readonly (readonly number[])[]; readonly widthM: number };
  readonly ridges: readonly { readonly points: readonly Vec2[] }[];
};

const ROOT = resolve(import.meta.dirname, '../..');
const CONTOUR_M = 20;
const GRADE_WINDOW_M = 20;

async function load<T>(file: string): Promise<T> {
  // runnerImport doesn't read the config file itself; the aliases are what the modules need.
  const { module } = await runnerImport<T>(resolve(ROOT, file), {
    root: ROOT,
    configFile: false,
    resolve: viteConfig.resolve,
    logLevel: 'error',
  });
  return module;
}

/** Height tint: river teal → valley green → hill ochre → rock grey → summit pale. */
const RAMP: readonly (readonly [number, number, number, number])[] = [
  [-25, 40, 80, 90],
  [-5, 70, 105, 70],
  [10, 95, 125, 75],
  [60, 145, 145, 90],
  [140, 150, 120, 85],
  [240, 135, 130, 125],
  [360, 220, 220, 215],
];

function tint(h: number): readonly [number, number, number] {
  const first = RAMP[0] ?? [0, 0, 0, 0];
  if (h <= first[0]) return [first[1], first[2], first[3]];
  for (let i = 1; i < RAMP.length; i++) {
    const a = RAMP[i - 1] ?? first;
    const b = RAMP[i] ?? first;
    if (h <= b[0]) {
      const t = (h - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
  }
  const last = RAMP[RAMP.length - 1] ?? first;
  return [last[1], last[2], last[3]];
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      seed: { type: 'string' },
      size: { type: 'string', default: '1024' },
      out: { type: 'string', default: 'docs/images/world-preview.png' },
      ground: { type: 'string' },
      /** `x0,z0,x1,z1`: render this square-ish window instead of the whole world. */
      region: { type: 'string' },
      contour: { type: 'string', default: String(CONTOUR_M) },
      /** Print the natural height every this many meters (route planning). */
      labels: { type: 'string' },
    },
  });
  const { KALAGHAT: world } = await load<{ KALAGHAT: Layout }>('src/content/world/layout.ts');
  const { terrainSpecOf } = await load<{ terrainSpecOf(w: Layout, seed?: number): unknown }>(
    'src/game/world/terrain-spec.ts',
  );
  const { createTerrain } = await load<{ createTerrain(spec: unknown): Terrain }>(
    'src/engine/procgen/terrain.ts',
  );
  const { catmullRom } = await load<{
    catmullRom(p: readonly (readonly number[])[], s: number): Polyline;
  }>('src/engine/procgen/spline.ts');

  const seed = values.seed === undefined ? world.seed : Number(values.seed);
  const size = Number(values.size);
  const t0 = performance.now();
  const terrain = createTerrain(terrainSpecOf(world, seed));
  const compileMs = performance.now() - t0;

  const half = world.halfExtentM;
  const [x0, z0, x1, z1] = values.region
    ? values.region.split(',').map(Number)
    : [-half, -half, half, half];
  const minX = Math.min(x0 ?? 0, x1 ?? 0);
  const maxZ = Math.max(z0 ?? 0, z1 ?? 0);
  const spanM = Math.max(Math.abs((x1 ?? 0) - (x0 ?? 0)), Math.abs((z1 ?? 0) - (z0 ?? 0)));
  const mPerPx = spanM / size;
  const contourM = Number(values.contour);
  // Pixel (i, j) → world (x, z): row 0 is the north edge (+z).
  const wx = (i: number): number => minX + (i + 0.5) * mPerPx;
  const wz = (j: number): number => maxZ - (j + 0.5) * mPerPx;

  const heights = new Float32Array(size * size);
  const ground = values.ground ? new Uint8Array(size * size * 3) : null;
  const sample = { height: 0, ground: new Float64Array(4) };
  const t1 = performance.now();
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      terrain.sample(wx(i), wz(j), sample);
      const h = sample.height;
      heights[j * size + i] = h;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      if (ground) {
        const [grass = 0, forest = 0, mud = 0, gravel = 0] = sample.ground;
        const k = (j * size + i) * 3;
        ground[k] = grass * 90 + forest * 35 + mud * 95 + gravel * 150;
        ground[k + 1] = grass * 160 + forest * 75 + mud * 70 + gravel * 150;
        ground[k + 2] = grass * 60 + forest * 40 + mud * 45 + gravel * 145;
      }
    }
  }
  const sampleUs = ((performance.now() - t1) * 1000) / (size * size);

  // Shaded relief: light from the NW, 45° up; contours every CONTOUR_M.
  const rgb = new Uint8Array(size * size * 3);
  const at = (i: number, j: number): number =>
    heights[Math.min(size - 1, Math.max(0, j)) * size + Math.min(size - 1, Math.max(0, i))] ?? 0;
  // Towards the light: NW (−x, +z) at 45° elevation.
  const light = [-0.5, Math.SQRT1_2, 0.5];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const h = at(i, j);
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * mPerPx);
      // Image rows grow southwards (−z).
      const dz = (at(i, j - 1) - at(i, j + 1)) / (2 * mPerPx);
      const len = Math.hypot(dx, 1, dz);
      const shade = Math.max(
        0,
        (-dx * (light[0] ?? 0) + (light[1] ?? 0) - dz * (light[2] ?? 0)) / len,
      );
      const contour =
        Math.floor(h / contourM) !== Math.floor(at(i + 1, j) / contourM) ||
        Math.floor(h / contourM) !== Math.floor(at(i, j + 1) / contourM);
      const [r, g, b] = tint(h);
      const k = 0.35 + 0.75 * shade * (contour ? 0.6 : 1);
      const p = (j * size + i) * 3;
      rgb[p] = Math.min(255, r * k);
      rgb[p + 1] = Math.min(255, g * k);
      rgb[p + 2] = Math.min(255, b * k);
    }
  }

  const px = (x: number): number => (x - minX) / mPerPx;
  const pz = (z: number): number => (maxZ - z) / mPerPx;
  const path = (line: Polyline): string => {
    let d = '';
    for (let k = 0; k < line.count; k++) {
      d += `${k === 0 ? 'M' : 'L'}${px(line.x[k] ?? 0).toFixed(1)},${pz(line.z[k] ?? 0).toFixed(1)}`;
    }
    return d;
  };
  const svg: string[] = [];
  for (let c = -half; c <= half; c += world.chunkSizeM) {
    svg.push(
      `<line x1="${px(c)}" y1="0" x2="${px(c)}" y2="${size}" stroke="#fff" stroke-opacity="0.1"/>`,
      `<line x1="0" y1="${pz(c)}" x2="${size}" y2="${pz(c)}" stroke="#fff" stroke-opacity="0.1"/>`,
    );
  }
  if (values.labels) {
    const step = Number(values.labels);
    const fontPx = Math.max(8, Math.round(size / 90));
    for (let x = Math.ceil(minX / step) * step; x <= minX + spanM; x += step) {
      for (let z = Math.floor(maxZ / step) * step; z >= maxZ - spanM; z -= step) {
        svg.push(
          `<circle cx="${px(x)}" cy="${pz(z)}" r="1.5" fill="#fff"/>`,
          `<text x="${px(x) + 2}" y="${pz(z) - 2}" font-family="Helvetica, Arial, sans-serif" font-size="${fontPx}" fill="#fff" fill-opacity="0.85">${terrain.naturalHeight(x, z).toFixed(0)}</text>`,
        );
      }
    }
  }
  const edge = world.playableHalfExtentM;
  svg.push(
    `<rect x="${px(-edge)}" y="${pz(edge)}" width="${(2 * edge) / mPerPx}" height="${(2 * edge) / mPerPx}" fill="none" stroke="#ff5050" stroke-dasharray="6 4" stroke-opacity="0.8"/>`,
  );
  for (const ridge of world.ridges) {
    svg.push(
      `<path d="${path(catmullRom(ridge.points, 10))}" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-dasharray="2 4" stroke-width="2"/>`,
    );
  }
  const river = catmullRom(world.river.points, 8);
  svg.push(
    `<path d="${path(river)}" fill="none" stroke="#3aa0ff" stroke-opacity="0.35" stroke-width="${Math.max(2, world.river.widthM / mPerPx)}" stroke-linejoin="round"/>`,
    `<path d="${path(river)}" fill="none" stroke="#3aa0ff" stroke-width="1.5"/>`,
  );
  for (const road of terrain.roads) {
    svg.push(
      `<path d="${path(road.line)}" fill="none" stroke="#1c1a17" stroke-width="4" stroke-linejoin="round"/>`,
      `<path d="${path(road.line)}" fill="none" stroke="#f4d36b" stroke-width="2" stroke-linejoin="round"/>`,
    );
  }
  // Pads are the POIs that have one, in order.
  const padHeight = new Map<string, number>();
  for (const [k, p] of world.pois.filter((q) => q.pad).entries()) {
    padHeight.set(p.id, terrain.padHeights[k] ?? Number.NaN);
  }
  for (const poi of world.pois) {
    const [x, z] = poi.position;
    if (poi.pad) {
      svg.push(
        `<circle cx="${px(x)}" cy="${pz(z)}" r="${poi.pad.radiusM / mPerPx}" fill="#ffffff" fill-opacity="0.18" stroke="#fff" stroke-width="1.5"/>`,
      );
    } else {
      svg.push(`<circle cx="${px(x)}" cy="${pz(z)}" r="4" fill="#fff"/>`);
    }
    const h = padHeight.get(poi.id);
    const label = h === undefined ? poi.name : `${poi.name} (${h.toFixed(0)} m)`;
    svg.push(
      `<text x="${px(x) + 8}" y="${pz(z) - 8}" font-family="Helvetica, Arial, sans-serif" font-size="${Math.round(size / 80)}" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${escapeXml(label)}</text>`,
    );
  }
  svg.push(
    `<text x="10" y="${size - 12}" font-family="Helvetica, Arial, sans-serif" font-size="${Math.round(size / 70)}" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">seed ${seed} · ${(spanM / 1000).toFixed(2)} km · ${contourM} m contours · grid ${world.chunkSizeM} m · height ${lo.toFixed(0)}…${hi.toFixed(0)} m · N up</text>`,
  );
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${svg.join('')}</svg>`,
  );

  const out = resolve(ROOT, values.out);
  await sharp(rgb, { raw: { width: size, height: size, channels: 3 } })
    .composite([{ input: overlay }])
    .png({ palette: true, quality: 90, effort: 10 })
    .toFile(out);
  if (ground && values.ground) {
    await sharp(ground, { raw: { width: size, height: size, channels: 3 } })
      .png({ palette: true, effort: 10 })
      .toFile(resolve(ROOT, values.ground));
  }

  console.log(
    `terrain: compile ${compileMs.toFixed(0)} ms, ${sampleUs.toFixed(2)} µs/sample, heights ${lo.toFixed(1)}…${hi.toFixed(1)} m`,
  );
  console.log('\nPOIs (natural → final at the centre; pad):');
  for (const poi of world.pois) {
    const [x, z] = poi.position;
    const natural = terrain.naturalHeight(x, z);
    const final = terrain.height(x, z);
    const h = padHeight.get(poi.id);
    const pad =
      h === undefined
        ? 'no pad'
        : `pad ${h.toFixed(1)} m${poi.pad?.heightM === undefined ? ' (natural)' : ''}, cut/fill ${(h - natural).toFixed(1)} m`;
    console.log(
      `  ${poi.id.padEnd(22)} natural ${natural.toFixed(1).padStart(7)}  final ${final.toFixed(1).padStart(7)}  ${pad}`,
    );
  }
  console.log(`\nRoads (length, rise, steepest ${GRADE_WINDOW_M} m grade):`);
  terrain.roads.forEach((road, r) => {
    const { line, heights: ys } = road;
    const s = new Float64Array(line.count);
    for (let k = 1; k < line.count; k++) {
      s[k] =
        (s[k - 1] ?? 0) +
        Math.hypot(
          (line.x[k] ?? 0) - (line.x[k - 1] ?? 0),
          (line.z[k] ?? 0) - (line.z[k - 1] ?? 0),
        );
    }
    let worst = 0;
    let worstAt = 0;
    let back = 0;
    for (let k = 0; k < line.count; k++) {
      while ((s[k] ?? 0) - (s[back] ?? 0) > GRADE_WINDOW_M) back++;
      const run = (s[k] ?? 0) - (s[back] ?? 0);
      if (run < GRADE_WINDOW_M / 2) continue;
      const grade = Math.abs((ys[k] ?? 0) - (ys[back] ?? 0)) / run;
      if (grade > worst) {
        worst = grade;
        worstAt = k;
      }
    }
    const rise = (ys[line.count - 1] ?? 0) - (ys[0] ?? 0);
    console.log(
      `  ${(world.roads[r]?.id ?? '?').padEnd(22)} ${(s[line.count - 1] ?? 0).toFixed(0).padStart(5)} m  rise ${rise.toFixed(1).padStart(6)} m  max ${(worst * 100).toFixed(1)}% at (${(line.x[worstAt] ?? 0).toFixed(0)}, ${(line.z[worstAt] ?? 0).toFixed(0)})`,
    );
  });
  console.log(`\nwrote ${values.out}${values.ground ? ` and ${values.ground}` : ''}`);
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

await main();
