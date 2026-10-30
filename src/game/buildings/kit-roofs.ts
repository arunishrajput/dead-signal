import type { SurfaceId } from '@content/world/surfaces';
import { Matrix4 } from 'three/webgpu';
import type { KitBuilder } from './kit-builder';
import type { KitDims, KitSlot, KitSpecOf, V3 } from './kit-types';

/**
 * Roofs (P10.1) over a footprint x ∈ [0, width], z ∈ [0, depth] (the walls' centrelines), with
 * y = 0 at the top of the walls. Pitched roofs (slate or tin; gable, ridge along x at the middle,
 * or lean-to, low at z = 0) are slabs tilted about x whose underside rests on the walls'
 * centrelines, overhanging every side; a gable gets a ridge cap, and the gable (or lean-to) ends
 * of the walls are filled up to the underside. A flat RCC roof is a slab with a drip edge and a
 * parapet flush with the walls' outside faces.
 */

/** Tin is a thin sheet; its collider is at least this thick, downward. */
const MIN_COLLIDER_M = 0.1;
/** The ridge cap's thickness. */
const CAP_M = 0.025;

export function buildRoof(
  spec: KitSpecOf<'roof'>,
  dims: KitDims,
  surfaces: Readonly<Record<KitSlot, SurfaceId>>,
  b: KitBuilder,
): void {
  const shape = spec.shape ?? (spec.style === 'rcc' ? 'flat' : 'gable');
  if ((spec.style === 'rcc') !== (shape === 'flat')) {
    throw new Error(`[kit] a ${spec.style} roof can't be ${shape} (RCC roofs are flat, only)`);
  }
  if (shape === 'flat') flatRoof(spec, dims, surfaces, b);
  else pitchedRoof(spec, shape, dims, surfaces, b);
}

function pitchedRoof(
  spec: KitSpecOf<'roof'>,
  shape: 'gable' | 'lean-to',
  dims: KitDims,
  surfaces: Readonly<Record<KitSlot, SurfaceId>>,
  b: KitBuilder,
): void {
  const r = dims.roof;
  const slate = spec.style === 'slate';
  const pitchDeg =
    spec.pitchDeg ??
    (shape === 'lean-to' ? r.leanToPitchDeg : slate ? r.slatePitchDeg : r.tinPitchDeg);
  const p = (pitchDeg * Math.PI) / 180;
  const tan = Math.tan(p);
  const o = spec.overhang ?? r.overhangM;
  const th = slate ? r.slateM : r.tinM;
  const top: KitSlot = slate ? 'slate' : 'tin';
  // Slate lies on plank sarking with a timber fascia; tin is one sheet both sides.
  const under: KitSlot = slate ? 'wood' : 'tin';
  const W = spec.width;
  const D = spec.depth;
  const gable = shape === 'gable';
  // Horizontal run of one slope, from the eaves (−o) to the ridge or the far eaves.
  const run = gable ? D / 2 + o : D + 2 * o;
  const L = run / Math.cos(p);
  // The slope's frame: y along its normal, z up the slope from the eaves' underside.
  const front = new Matrix4()
    .makeTranslation(0, -o * tan, -o)
    .multiply(new Matrix4().makeRotationX(-p));
  const slopes = [front];
  if (gable) {
    slopes.push(
      new Matrix4()
        .makeTranslation(W, 0, D)
        .multiply(new Matrix4().makeRotationY(Math.PI))
        .multiply(front),
    );
  }
  const soffit = dims.exposure.soffit;
  for (const m of slopes) {
    const min: V3 = [-o, 0, 0];
    const max: V3 = [W + o, th, L];
    b.box(top, min, max, { py: 1 }, m);
    b.box(under, min, max, { ny: soffit, nz: 1, nx: 1, px: 1, ...(gable ? {} : { pz: 1 }) }, m);
    b.collider([-o, th - Math.max(th, MIN_COLLIDER_M), 0], max, surfaces[top], m);
    if (gable) {
      // The cap's top meets its mirror exactly over the ridge line.
      const past = (th + CAP_M) * tan;
      b.box(
        top,
        [-o, th, L - r.ridgeM],
        [W + o, th + CAP_M, L + past],
        {
          py: 1,
          nz: 1,
          nx: 1,
          px: 1,
        },
        m,
      );
    }
  }

  const infill = spec.infill ?? 'paint';
  if (infill === 'none') return;
  const tw = spec.wall ?? dims.wallM;
  const h = tw / 2;
  const y = (z: number): number => z * tan;
  if (gable) {
    for (const [x, n] of [
      [0, -1],
      [W, 1],
    ] as const) {
      const tri = (xx: number): V3[] => [
        [xx, 0, 0],
        [xx, 0, D],
        [xx, y(D / 2), D / 2],
      ];
      b.polygon(infill, tri(x + n * h), [n, 0, 0], 1);
      b.polygon(infill, tri(x - n * h), [-n, 0, 0], 0);
    }
    return;
  }
  // Lean-to: right triangles at both ends, a strip on the high (back) wall.
  for (const [x, n] of [
    [0, -1],
    [W, 1],
  ] as const) {
    const tri = (xx: number, zEnd: number): V3[] => [
      [xx, 0, 0],
      [xx, 0, zEnd],
      [xx, y(zEnd), zEnd],
    ];
    b.polygon(infill, tri(x + n * h, D + h), [n, 0, 0], 1);
    b.polygon(infill, tri(x - n * h, D - h), [-n, 0, 0], 0);
  }
  const strip = (z: number, x0: number, x1: number): [V3, V3, V3, V3] => [
    [x0, 0, z],
    [x1, 0, z],
    [x1, y(z), z],
    [x0, y(z), z],
  ];
  b.quad(infill, strip(D + h, -h, W + h), [0, 0, 1], 1);
  b.quad(infill, strip(D - h, h, W - h), [0, 0, -1], 0);
}

function flatRoof(
  spec: KitSpecOf<'roof'>,
  dims: KitDims,
  surfaces: Readonly<Record<KitSlot, SurfaceId>>,
  b: KitBuilder,
): void {
  const W = spec.width;
  const D = spec.depth;
  const tw = spec.wall ?? dims.wallM;
  const h = tw / 2;
  const s = dims.slabM;
  const e = h + dims.parapet.dripM;
  const slabMin: V3 = [-e, 0, -e];
  const slabMax: V3 = [W + e, s, D + e];
  b.box('concrete', slabMin, slabMax, { py: 1, nx: 1, px: 1, nz: 1, pz: 1 });
  b.box('paint', slabMin, slabMax, { ny: 0 });
  b.collider(slabMin, slabMax, surfaces.concrete);

  const ph = spec.parapet ?? dims.parapet.heightM;
  if (ph <= 0) return;
  const tp = dims.parapet.thicknessM;
  const y0 = s;
  const y1 = s + ph;
  const parapet = (min: V3, max: V3, paint: Parameters<KitBuilder['box']>[3]): void => {
    b.box('paint', min, max, paint);
    b.box('concrete', min, max, { py: 1 });
    b.collider(min, max, surfaces.concrete);
  };
  // Front and back run the full length; the sides fit between them.
  parapet([-h, y0, -h], [W + h, y1, -h + tp], { nz: 1, pz: 1, nx: 1, px: 1 });
  parapet([-h, y0, D + h - tp], [W + h, y1, D + h], { nz: 1, pz: 1, nx: 1, px: 1 });
  parapet([-h, y0, -h + tp], [-h + tp, y1, D + h - tp], { nx: 1, px: 1 });
  parapet([W + h - tp, y0, -h + tp], [W + h, y1, D + h - tp], { nx: 1, px: 1 });
}
