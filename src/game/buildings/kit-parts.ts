import type { SurfaceId } from '@content/world/surfaces';
import { chamferBox } from '@engine/procgen';
import { Matrix4 } from 'three/webgpu';
import type { KitBuilder } from './kit-builder';
import { allFaces } from './kit-builder';
import type { KitDims, KitSlot, KitSpecOf, V3 } from './kit-types';

/**
 * The kit's other pieces (P10.1): slabs, stairs, balconies, rolling shutters, pillars and
 * chhajja sunshades. Frames as in `kit.ts`: slabs, balconies and sunshades span x ∈ [0, width],
 * z ∈ [0, depth]; balconies and sunshades stick out along +z from a wall at z = 0.
 */

type Surfaces = Readonly<Record<KitSlot, SurfaceId>>;

/** A floor or ceiling: top at y = 0, `thickness` deep. */
export function buildSlab(spec: KitSpecOf<'slab'>, d: KitDims, s: Surfaces, b: KitBuilder): void {
  const th = spec.thickness ?? d.slabM;
  const top = spec.top ?? 'concrete';
  const min: V3 = [0, -th, 0];
  const max: V3 = [spec.width, 0, spec.depth];
  const out = spec.outdoor ? 1 : 0;
  b.box(top, min, max, { py: out });
  b.box(spec.bottom ?? 'paint', min, max, { ny: 0 });
  // The edges sit inside the walls unless the slab is out in the open.
  b.box('concrete', min, max, allFaces(spec.outdoor ? 1 : d.exposure.reveal, ['py', 'ny']));
  b.collider(min, max, s[top]);
}

/**
 * A flight on a waist slab, x ∈ [0, width], climbing +z from z = 0 to `run` and y = 0 to `rise`;
 * the top tread is flush with the floor above. Collider: one ramp box through the middle of the
 * steps (the controller glides up it) and a box under the top tread.
 */
export function buildStairs(
  spec: KitSpecOf<'stairs'>,
  d: KitDims,
  s: Surfaces,
  b: KitBuilder,
): void {
  const n = spec.steps ?? Math.max(1, Math.round(spec.rise / d.stairs.riserM));
  const r = spec.rise / n;
  const t = spec.run / n;
  const W = spec.width;
  const slot = spec.slot ?? 'concrete';
  const e = spec.outdoor ? 1 : 0;
  const angle = Math.atan2(r, t);
  // The soffit: parallel to the line of inner corners, `waistM` below it.
  const drop = d.stairs.waistM / Math.cos(angle);
  const footZ = drop / Math.tan(angle);
  for (let i = 0; i < n; i++) {
    const z0 = i * t;
    const z1 = z0 + t;
    const y0 = i * r;
    const y1 = y0 + r;
    b.quad(
      slot,
      [
        [0, y0, z0],
        [W, y0, z0],
        [W, y1, z0],
        [0, y1, z0],
      ],
      [0, 0, -1],
      e,
    );
    b.quad(
      slot,
      [
        [0, y1, z0],
        [W, y1, z0],
        [W, y1, z1],
        [0, y1, z1],
      ],
      [0, 1, 0],
      e,
    );
  }
  const back = spec.rise - drop;
  b.quad(
    slot,
    [
      [0, back, spec.run],
      [W, back, spec.run],
      [W, spec.rise, spec.run],
      [0, spec.rise, spec.run],
    ],
    [0, 0, 1],
    e,
  );
  const sn = Math.cos(angle);
  const sz = Math.sin(angle);
  b.quad(
    slot,
    [
      [0, 0, footZ],
      [W, 0, footZ],
      [W, back, spec.run],
      [0, back, spec.run],
    ],
    [0, -sn, sz],
    e,
  );
  for (const [x, nx] of [
    [0, -1],
    [W, 1],
  ] as const) {
    const profile: V3[] = [[x, 0, 0]];
    for (let i = 0; i < n; i++)
      profile.push([x, (i + 1) * r, i * t], [x, (i + 1) * r, (i + 1) * t]);
    profile.push([x, back, spec.run], [x, 0, footZ]);
    b.polygon(slot, profile, [nx, 0, 0], e);
  }

  // The ramp's top runs from the floor half a tread before the first riser to the top floor
  // half a tread before the end, through the middle of every step.
  const thick = 0.3;
  const length = Math.hypot(spec.run, spec.rise);
  const ramp = new Matrix4()
    .makeTranslation(0, 0, -t / 2)
    .multiply(new Matrix4().makeRotationX(-angle));
  b.collider([0, -thick, 0], [W, 0, length], s[slot], ramp);
  b.collider([0, spec.rise - thick, spec.run - t], [W, spec.rise, spec.run], s[slot]);
}

/** A cantilevered slab with a railing on its three open sides; its floor is at y = 0. */
export function buildBalcony(
  spec: KitSpecOf<'balcony'>,
  d: KitDims,
  s: Surfaces,
  b: KitBuilder,
): void {
  const bd = d.balcony;
  const W = spec.width;
  const D = spec.depth;
  const min: V3 = [0, -bd.slabM, 0];
  const max: V3 = [W, 0, D];
  b.box('concrete', min, max, { py: 1, ny: d.exposure.soffit, pz: 1, nx: 1, px: 1 });
  b.collider(min, max, s.concrete);

  const wood = spec.railing === 'wood';
  const slot: KitSlot = wood ? 'wood' : 'metal';
  const style = wood ? bd.wood : bd.metal;
  const inset = bd.insetM;
  const H = bd.railingM;
  const post = wood ? bd.postM * 1.4 : bd.postM;
  const rail = bd.railM;
  // The three runs: left side (outward), front, right side (back to the wall).
  const runs: readonly (readonly [V3, V3])[] = [
    [
      [inset, 0, 0],
      [inset, 0, D - inset],
    ],
    [
      [inset, 0, D - inset],
      [W - inset, 0, D - inset],
    ],
    [
      [W - inset, 0, D - inset],
      [W - inset, 0, 0],
    ],
  ];
  const boxAround = (a: V3, c: V3, half: number, y0: number, y1: number, faces = allFaces(1)) =>
    b.box(
      slot,
      [Math.min(a[0], c[0]) - half, y0, Math.min(a[2], c[2]) - half],
      [Math.max(a[0], c[0]) + half, y1, Math.max(a[2], c[2]) + half],
      faces,
    );
  for (const [a, c] of runs) {
    const len = Math.hypot(c[0] - a[0], c[2] - a[2]);
    const posts = Math.max(1, Math.ceil(len / bd.postSpacingM));
    for (let i = 0; i <= posts; i++) {
      const f = i / posts;
      const p: V3 = [a[0] + (c[0] - a[0]) * f, 0, a[2] + (c[2] - a[2]) * f];
      boxAround(p, p, post / 2, 0, H, allFaces(1, ['ny']));
    }
    // Top and bottom rails, then the balusters between them.
    boxAround(a, c, rail / 2, H - rail, H, allFaces(1, ['ny']));
    boxAround(a, c, rail / 2, 0.08, 0.08 + rail * 0.6, allFaces(1));
    const bars = Math.max(1, Math.round(len / style.spacingM) - 1);
    const across = c[0] !== a[0];
    for (let i = 1; i <= bars; i++) {
      const f = i / (bars + 1);
      const x = a[0] + (c[0] - a[0]) * f;
      const z = a[2] + (c[2] - a[2]) * f;
      // Wooden balusters are flat boards across the run; iron ones square bars.
      const hx = across ? style.barM / 2 : wood ? 0.012 : style.barM / 2;
      const hz = across ? (wood ? 0.012 : style.barM / 2) : style.barM / 2;
      b.box(slot, [x - hx, 0.08 + rail * 0.6, z - hz], [x + hx, H - rail, z + hz], {
        px: 1,
        nx: 1,
        pz: 1,
        nz: 1,
      });
    }
    b.collider(
      [Math.min(a[0], c[0]) - post / 2, 0, Math.min(a[2], c[2]) - post / 2],
      [Math.max(a[0], c[0]) + post / 2, H, Math.max(a[2], c[2]) + post / 2],
      s[slot],
    );
  }
}

/**
 * A rolling shop shutter for an opening x ∈ [0, width], y ∈ [0, height], mounted on the wall's
 * outside face at z = 0 and standing out towards −z (the wall's outside): side guides, the roll
 * box above the opening, the slatted curtain down to `(1 − open) × height` and its bottom bar.
 */
export function buildShutter(
  spec: KitSpecOf<'shutter'>,
  d: KitDims,
  s: Surfaces,
  b: KitBuilder,
): void {
  const rd = d.rolling;
  const W = spec.width;
  const H = spec.height;
  const g = rd.guideM;
  const gd = rd.guideDepthM;
  const sides = { nz: 1, nx: 1, px: 1 };
  b.box('metal', [-g, 0, -gd], [0, H, 0], sides);
  b.box('metal', [W, 0, -gd], [W + g, H, 0], sides);
  b.box('metal', [-g, H, -rd.housingDepthM], [W + g, H + rd.housingM, 0], {
    nz: 1,
    py: 1,
    ny: d.exposure.soffit,
    nx: 1,
    px: 1,
  });
  const bottom = (spec.open ?? 0) * H;
  const z = -gd / 2;
  if (H - bottom > 1e-3) {
    const curtain = (zz: number): [V3, V3, V3, V3] => [
      [0, bottom, zz],
      [W, bottom, zz],
      [W, H, zz],
      [0, H, zz],
    ];
    b.quad('tin', curtain(z - 0.002), [0, 0, -1], 1);
    b.quad('tin', curtain(z + 0.002), [0, 0, 1], 0);
    // Slats run across: the corrugated texture turns a quarter.
    b.turnUv('tin');
    b.collider([0, bottom, -gd], [W, H, 0], s.tin);
  }
  const bar = Math.min(rd.bottomBarM, Math.max(H - bottom, rd.bottomBarM));
  const y0 = Math.min(bottom, H - bar);
  b.box('metal', [0, y0, z - 0.015], [W, y0 + bar, z + 0.015], { nz: 1, pz: 0, ny: 1, py: 1 });
}

/** A square column standing on y = 0, centred on x = z = 0: a stone base and a cap. */
export function buildPillar(
  spec: KitSpecOf<'pillar'>,
  d: KitDims,
  s: Surfaces,
  b: KitBuilder,
): void {
  const pd = d.pillar;
  const size = spec.size ?? pd.sizeM;
  const base = size / 2 + 0.06;
  const cap = size / 2 + 0.05;
  const capM = 0.15;
  b.box('masonry', [-base, 0, -base], [base, pd.baseM, base], allFaces(1, ['ny']));
  const shaft = spec.height - pd.baseM - capM;
  b.append(
    spec.slot ?? 'paint',
    chamferBox({ size: [size, shaft, size], center: [0, 0, 0], bevelM: pd.bevelM }),
    1,
    new Matrix4().makeTranslation(0, pd.baseM + shaft / 2, 0),
  );
  b.box('concrete', [-cap, spec.height - capM, -cap], [cap, spec.height, cap], allFaces(1));
  b.collider([-base, 0, -base], [base, spec.height, base], s[spec.slot ?? 'paint']);
}

/** A concrete chhajja: thick at the wall (z = 0), thinner at its edge, its top falling outward. */
export function buildAwning(
  spec: KitSpecOf<'awning'>,
  d: KitDims,
  s: Surfaces,
  b: KitBuilder,
): void {
  const { rootM, edgeM } = d.awning;
  const W = spec.width;
  const D = spec.depth;
  const fall = rootM - edgeM;
  const len = Math.hypot(D, fall);
  b.quad(
    'concrete',
    [
      [0, rootM, 0],
      [W, rootM, 0],
      [W, edgeM, D],
      [0, edgeM, D],
    ],
    [0, D / len, fall / len],
    1,
  );
  b.quad(
    'concrete',
    [
      [0, 0, 0],
      [W, 0, 0],
      [W, 0, D],
      [0, 0, D],
    ],
    [0, -1, 0],
    d.exposure.soffit,
  );
  b.quad(
    'concrete',
    [
      [0, 0, D],
      [W, 0, D],
      [W, edgeM, D],
      [0, edgeM, D],
    ],
    [0, 0, 1],
    1,
  );
  for (const [x, nx] of [
    [0, -1],
    [W, 1],
  ] as const) {
    b.polygon(
      'concrete',
      [
        [x, 0, 0],
        [x, 0, D],
        [x, edgeM, D],
        [x, rootM, 0],
      ],
      [nx, 0, 0],
      1,
    );
  }
  b.collider([0, 0, 0], [W, rootM, D], s.concrete);
}
