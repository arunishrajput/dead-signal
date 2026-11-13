/**
 * The Pishach's mesh (P14.4, GDD §8.2, §13), built in code once per session: one skinned
 * `BufferGeometry` (one draw) of lofted tubes and ellipsoids over an 18-bone skeleton. The bind
 * pose stands tall facing −Z (right = +X), every bone's local rotation the identity, so the
 * animator (`body-animator.ts`) reasons in the model's own axes. Gaunt: a pinched waist under a
 * ribcage whose ribs stand out, a knuckled spine, shoulder blades and collarbones, knobbed knees
 * and elbows, long arms with long fingers, a jutting skull and jaw with teeth, sunken eyes.
 *
 * Attributes: `position`, `normal`, `color` (linear albedo: ash-grey skin, soot-black hands and
 * feet, pale ribs, a dark mouth), `_eye` (1 on the eyes: the material's eyeshine), `skinIndex`
 * (two bones per vertex, blended across each joint) and `skinWeight`. Float32 throughout (WebGPU
 * has no single-component normalized 16-bit vertex format).
 */
import type { PishachBodyTuning } from '@content/creatures/pishach';
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
} from 'three/webgpu';

/** The skeleton, parents before children (`PISHACH_BONE_PARENTS`). */
export const PISHACH_BONES = [
  'pelvis',
  'spine',
  'chest',
  'neck',
  'head',
  'jaw',
  'thigh.L',
  'shin.L',
  'foot.L',
  'thigh.R',
  'shin.R',
  'foot.R',
  'upperArm.L',
  'forearm.L',
  'hand.L',
  'upperArm.R',
  'forearm.R',
  'hand.R',
] as const;
export type PishachBoneName = (typeof PISHACH_BONES)[number];

export const BONE = {
  pelvis: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  jaw: 5,
  thighL: 6,
  shinL: 7,
  footL: 8,
  thighR: 9,
  shinR: 10,
  footR: 11,
  upperArmL: 12,
  forearmL: 13,
  handL: 14,
  upperArmR: 15,
  forearmR: 16,
  handR: 17,
} as const;

export const PISHACH_BONE_PARENTS: readonly number[] = [
  -1, 0, 1, 2, 3, 4, 0, 6, 7, 0, 9, 10, 2, 12, 13, 2, 15, 16,
];

type V3 = readonly [number, number, number];

/** The bind pose: each bone's origin in model space (metres). */
export type PishachBind = {
  readonly positions: readonly V3[];
  /** Ground to the sole; handy heights for the animator and tests. */
  readonly pelvisY: number;
  readonly shoulderY: number;
};

export function pishachBind(t: PishachBodyTuning): PishachBind {
  const S = t.skeleton;
  const ankleY = S.ankleM;
  const kneeY = ankleY + S.shinM;
  const hipY = kneeY + S.thighM;
  const pelvisY = hipY + S.hipDropM;
  const spineY = pelvisY + S.spineM;
  const chestY = spineY + S.chestM;
  const neckY = chestY + S.ribcageM;
  const headY = neckY + S.neckM;
  const shoulderY = neckY - S.shoulderDropM;
  const elbowY = shoulderY - S.upperArmM;
  const wristY = elbowY - S.forearmM;
  const h = S.hipHalfWidthM;
  const s = S.shoulderHalfWidthM;
  const positions: V3[] = [
    [0, pelvisY, 0],
    [0, spineY, 0],
    [0, chestY, 0],
    [0, neckY, 0],
    [0, headY, 0],
    [0, headY + S.jawHinge.upM, -S.jawHinge.forwardM],
    [-h, hipY, 0],
    [-h, kneeY, 0],
    [-h, ankleY, 0],
    [h, hipY, 0],
    [h, kneeY, 0],
    [h, ankleY, 0],
    [-s, shoulderY, 0],
    [-s, elbowY, 0],
    [-s, wristY, 0],
    [s, shoulderY, 0],
    [s, elbowY, 0],
    [s, wristY, 0],
  ];
  return { positions, pelvisY, shoulderY };
}

/** A body's own bones in the bind pose, parented (`bones[0]`, the pelvis, is the root). */
export function createPishachBones(bind: PishachBind): Bone[] {
  const bones = PISHACH_BONES.map((name, i) => {
    const bone = new Bone();
    bone.name = name;
    const p = bind.positions[i] as V3;
    const parent = PISHACH_BONE_PARENTS[i] ?? -1;
    const pp: V3 = parent >= 0 ? (bind.positions[parent] as V3) : [0, 0, 0];
    bone.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    return bone;
  });
  for (let i = 0; i < bones.length; i++) {
    const parent = PISHACH_BONE_PARENTS[i] ?? -1;
    if (parent >= 0) (bones[parent] as Bone).add(bones[i] as Bone);
  }
  return bones;
}

// --- the builder ------------------------------------------------------------------------------

type Builder = {
  readonly pos: number[];
  readonly col: number[];
  readonly eye: number[];
  readonly si: number[];
  readonly sw: number[];
  readonly idx: number[];
};

/** Two bones and the second's weight. */
type Skin = { a: number; b: number; w: number };

type Palette = {
  readonly skin: Color;
  readonly soot: Color;
  readonly rib: Color;
  readonly mouth: Color;
  readonly teeth: Color;
  readonly eye: Color;
  readonly mottle: number;
};

const _c = new Color();

/** A cheap deterministic hash in [0, 1) of a position (the skin's mottling). */
function hash3(x: number, y: number, z: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function pushVertex(
  b: Builder,
  x: number,
  y: number,
  z: number,
  color: Color,
  skin: Skin,
  eye: number,
  mottle: number,
): number {
  const i = b.pos.length / 3;
  b.pos.push(x, y, z);
  // Mottled: blotches (a coarse hash) and grain (a fine one).
  const m = 1 + mottle * ((hash3(x * 9, y * 9, z * 9) - 0.5) * 1.4 + (hash3(x, y, z) - 0.5) * 0.6);
  b.col.push(color.r * m, color.g * m, color.b * m);
  b.eye.push(eye);
  const w = Math.min(1, Math.max(0, skin.w));
  if (skin.a === skin.b || w <= 0) {
    b.si.push(skin.a, 0, 0, 0);
    b.sw.push(1, 0, 0, 0);
  } else if (w >= 1) {
    b.si.push(skin.b, 0, 0, 0);
    b.sw.push(1, 0, 0, 0);
  } else {
    b.si.push(skin.a, skin.b, 0, 0);
    b.sw.push(1 - w, w, 0, 0);
  }
  return i;
}

type LoftSpec = {
  readonly a: V3;
  readonly b: V3;
  readonly rings: number;
  readonly segments: number;
  /** Rounded caps beyond each end, m (0: open). */
  readonly capA: number;
  readonly capB: number;
  /** Radii (side, depth) at `t` (0 at a … 1 at b) and angle (cos, sin; sin > 0 is the back). */
  radius(t: number, c: number, s: number, out: { rs: number; rd: number }): void;
  color(t: number, c: number, s: number, out: Color): void;
  skin(t: number, out: Skin): void;
  readonly eye?: number;
};

const _r = { rs: 0, rd: 0 };
const _skin: Skin = { a: 0, b: 0, w: 0 };

/**
 * A tube from `a` to `b` with an elliptical cross-section: `side` is across the axis (the model's
 * X for an upright or hanging segment) and `depth` front to back (+Z, the back).
 */
function loft(bd: Builder, spec: LoftSpec, mottle: number): void {
  const [ax, ay, az] = spec.a;
  const [bx, by, bz] = spec.b;
  let dx = bx - ax;
  let dy = by - ay;
  let dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len;
  dy /= len;
  dz /= len;
  // side = d × Z (X for an upright axis), else d × X for an axis along Z.
  let sx = dy;
  let sy = -dx;
  let sz = 0;
  if (Math.hypot(sx, sy) < 1e-4) {
    sx = 0;
    sy = dz;
    sz = -dy;
  }
  const sl = Math.hypot(sx, sy, sz);
  sx /= sl;
  sy /= sl;
  sz /= sl;
  // depth = side × d
  const ex = sy * dz - sz * dy;
  const ey = sz * dx - sx * dz;
  const ez = sx * dy - sy * dx;

  const n = spec.segments;
  const eye = spec.eye ?? 0;
  const rings: number[] = [];
  /** One ring at `t` along the axis (beyond [0, 1] on the caps), radii scaled by `k`. */
  const ring = (t: number, k: number): void => {
    const tc = Math.min(1, Math.max(0, t));
    const cx = ax + dx * len * t;
    const cy = ay + dy * len * t;
    const cz = az + dz * len * t;
    spec.skin(tc, _skin);
    const first = bd.pos.length / 3;
    for (let j = 0; j < n; j++) {
      const th = (j / n) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      spec.radius(tc, c, s, _r);
      spec.color(tc, c, s, _c);
      const ox = sx * c * _r.rs * k + ex * s * _r.rd * k;
      const oy = sy * c * _r.rs * k + ey * s * _r.rd * k;
      const oz = sz * c * _r.rs * k + ez * s * _r.rd * k;
      pushVertex(bd, cx + ox, cy + oy, cz + oz, _c, _skin, eye, mottle);
    }
    rings.push(first);
  };
  const pole = (t: number): number => {
    const tc = Math.min(1, Math.max(0, t));
    spec.skin(tc, _skin);
    spec.color(tc, 1, 0, _c);
    return pushVertex(
      bd,
      ax + dx * len * t,
      ay + dy * len * t,
      az + dz * len * t,
      _c,
      _skin,
      eye,
      mottle,
    );
  };

  let poleA = -1;
  if (spec.capA > 0) {
    poleA = pole(-spec.capA / len);
    ring((-spec.capA * 0.6) / len, 0.75);
  }
  for (let i = 0; i <= spec.rings; i++) ring(i / spec.rings, 1);
  let poleB = -1;
  if (spec.capB > 0) {
    ring(1 + (spec.capB * 0.6) / len, 0.75);
    poleB = pole(1 + spec.capB / len);
  }
  // Quads between consecutive rings (wound outward-facing for an axis a → b).
  for (let r = 0; r + 1 < rings.length; r++) {
    const r0 = rings[r] as number;
    const r1 = rings[r + 1] as number;
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      bd.idx.push(r0 + j, r1 + j, r0 + j1, r0 + j1, r1 + j, r1 + j1);
    }
  }
  const firstRing = rings[0] as number;
  const lastRing = rings[rings.length - 1] as number;
  if (poleA >= 0) {
    for (let j = 0; j < n; j++) bd.idx.push(poleA, firstRing + j, firstRing + ((j + 1) % n));
  }
  if (poleB >= 0) {
    for (let j = 0; j < n; j++) bd.idx.push(poleB, lastRing + ((j + 1) % n), lastRing + j);
  }
}

/** A UV ellipsoid; `shape` may move each unit-sphere point before it's scaled by the radii. */
function ellipsoid(
  bd: Builder,
  center: V3,
  radii: V3,
  lat: number,
  lon: number,
  color: (x: number, y: number, z: number, out: Color) => void,
  skin: Skin,
  eye: number,
  mottle: number,
  shape?: (p: { x: number; y: number; z: number }) => void,
): void {
  const p = { x: 0, y: 0, z: 0 };
  const first = bd.pos.length / 3;
  for (let i = 0; i <= lat; i++) {
    const v = (i / lat) * Math.PI;
    for (let j = 0; j < lon; j++) {
      const u = (j / lon) * Math.PI * 2;
      p.x = Math.sin(v) * Math.cos(u);
      p.y = Math.cos(v);
      p.z = Math.sin(v) * Math.sin(u);
      shape?.(p);
      const x = center[0] + p.x * radii[0];
      const y = center[1] + p.y * radii[1];
      const z = center[2] + p.z * radii[2];
      color(p.x, p.y, p.z, _c);
      pushVertex(bd, x, y, z, _c, skin, eye, mottle);
    }
  }
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const j1 = (j + 1) % lon;
      const a = first + i * lon + j;
      const b = first + i * lon + j1;
      const c = first + (i + 1) * lon + j;
      const d = first + (i + 1) * lon + j1;
      bd.idx.push(a, b, c, b, d, c);
    }
  }
}

/** A thin cone (a tooth, a claw) from `base` toward `dir` (unit), `len` long. */
function cone(
  bd: Builder,
  base: V3,
  dir: V3,
  len: number,
  radius: number,
  color: Color,
  skin: Skin,
  mottle: number,
): void {
  loft(
    bd,
    {
      a: base,
      b: [base[0] + dir[0] * len, base[1] + dir[1] * len, base[2] + dir[2] * len],
      rings: 1,
      segments: 4,
      capA: radius * 0.5,
      capB: 0,
      radius: (t, _c2, _s, out) => {
        out.rs = radius * (1 - t * 0.95);
        out.rd = out.rs;
      },
      color: (_t, _c2, _s, out) => out.copy(color),
      skin: (_t, out) => {
        out.a = skin.a;
        out.b = skin.b;
        out.w = skin.w;
      },
    },
    mottle,
  );
}

/** A limb segment's skin: its bone, blended half-way into the parent and child at the joints. */
function limbSkin(own: number, parent: number, child: number, blend: number) {
  return (t: number, out: Skin): void => {
    out.a = own;
    out.b = own;
    out.w = 0;
    if (parent >= 0 && t < blend) {
      out.a = own;
      out.b = parent;
      out.w = 0.5 * (1 - t / blend);
    } else if (child >= 0 && t > 1 - blend) {
      out.a = own;
      out.b = child;
      out.w = 0.5 * ((t - (1 - blend)) / blend);
    }
  };
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Piecewise-linear lookup of `ys` → `vs` (clamped). */
function keyed(ys: readonly number[], vs: readonly number[], y: number): number {
  if (y <= (ys[0] as number)) return vs[0] as number;
  for (let i = 0; i + 1 < ys.length; i++) {
    const y0 = ys[i] as number;
    const y1 = ys[i + 1] as number;
    if (y <= y1) return lerp(vs[i] as number, vs[i + 1] as number, (y - y0) / (y1 - y0 || 1));
  }
  return vs[vs.length - 1] as number;
}

const LIMB_BLEND = 0.22;
const LIMB_RINGS = 7;
const LIMB_SEGMENTS = 9;

/** The geometry and its bind pose. The geometry is shared by every Pishach body (never per body). */
export function createPishachGeometry(t: PishachBodyTuning): {
  geometry: BufferGeometry;
  bind: PishachBind;
} {
  const bind = pishachBind(t);
  const P = bind.positions;
  const S = t.skeleton;
  const H = t.shape;
  const L = t.look;
  const pal: Palette = {
    skin: new Color(L.skin),
    soot: new Color(L.soot),
    rib: new Color(L.ribHighlight),
    mouth: new Color(L.mouth),
    teeth: new Color(L.teeth),
    eye: new Color(L.eye),
    mottle: L.mottle,
  };
  const bd: Builder = { pos: [], col: [], eye: [], si: [], sw: [], idx: [] };
  const mot = pal.mottle;
  const at = (i: number): V3 => P[i] as V3;
  const pelvisY = at(BONE.pelvis)[1];
  const spineY = at(BONE.spine)[1];
  const chestY = at(BONE.chest)[1];
  const neckY = at(BONE.neck)[1];
  const headY = at(BONE.head)[1];

  // --- the torso: hips, a pinched waist, the ribcage, the shoulders -------------------------
  const torsoA: V3 = [0, pelvisY - 0.07, 0];
  const torsoB: V3 = [0, neckY + 0.025, 0];
  const torsoLen = torsoB[1] - torsoA[1];
  const ribFrom = chestY + 0.03;
  const ribTo = neckY - 0.05;
  const ys = [torsoA[1], pelvisY, spineY, chestY + 0.02, chestY + 0.08, ribTo - 0.02, neckY - 0.03];
  const sideR = [
    H.hips[0] * 0.75,
    H.hips[0],
    H.waist[0],
    H.waist[0] * 1.15,
    H.ribcage[0] * 0.92,
    H.ribcage[0],
    H.shoulders[0],
  ];
  const depthR = [
    H.hips[1] * 0.75,
    H.hips[1],
    H.waist[1],
    H.waist[1] * 1.1,
    H.ribcage[1] * 0.95,
    H.ribcage[1],
    H.shoulders[1],
  ];
  const ribWave = (y: number): number => {
    if (y < ribFrom || y > ribTo) return 0;
    const u = (y - ribFrom) / (ribTo - ribFrom);
    const w = 0.5 + 0.5 * Math.cos(2 * Math.PI * H.ribs * u);
    return w * w * w;
  };
  const frontMask = (s: number): number => Math.min(1, Math.max(0, (0.55 - s) / 0.7));
  const spineKnuckle = (s: number, y: number): number =>
    Math.max(0, s) ** 14 * (0.55 + 0.45 * Math.cos((2 * Math.PI * y) / 0.034));
  const torsoY = (tt: number): number => torsoA[1] + torsoLen * tt;
  loft(
    bd,
    {
      a: torsoA,
      b: torsoB,
      rings: 44,
      segments: 18,
      capA: 0.03,
      capB: 0,
      radius: (tt, _c2, s, out) => {
        const y = torsoY(tt);
        // The neck's base: the shoulders draw in to the neck.
        const top = smooth(neckY - 0.03, torsoB[1], y);
        let rs = lerp(keyed(ys, sideR, y), H.neckR * 1.15, top);
        let rd = lerp(keyed(ys, depthR, y), H.neckR * 1.1, top);
        const ribs = 1 + H.ribDepth * ribWave(y) * frontMask(s);
        const ridge = 1 + H.spineRidge * spineKnuckle(s, y);
        // The belly sinks under the ribs (front only).
        const sunk =
          s < 0
            ? 1 -
              0.25 * smooth(spineY - 0.05, spineY, y) * (1 - smooth(chestY, chestY + 0.06, y)) * -s
            : 1;
        rs *= ribs;
        rd *= ribs * ridge * sunk;
        out.rs = rs;
        out.rd = rd;
      },
      color: (tt, _c2, s, out) => {
        const y = torsoY(tt);
        const wave = ribWave(y);
        const mask = frontMask(s);
        out.copy(pal.skin);
        if (y >= ribFrom && y <= ribTo) {
          // Ridges pale, the grooves between them sooty.
          out.lerp(pal.rib, wave * mask * 0.5);
          out.lerp(pal.soot, (1 - wave) * mask * 0.18);
        }
        out.lerp(pal.rib, spineKnuckle(s, y) * 0.6);
        // Grime gathers low on the belly and the hips.
        out.lerp(pal.soot, 0.35 * (1 - smooth(pelvisY - 0.05, spineY + 0.05, y)));
      },
      skin: (tt, out) => {
        const y = torsoY(tt);
        // pelvis → spine → chest (the ribcage) → neck, blended between bone origins.
        const keys = [pelvisY, spineY, chestY + 0.05, neckY - 0.01, torsoB[1] + 0.04];
        const bones = [BONE.pelvis, BONE.spine, BONE.chest, BONE.chest, BONE.neck];
        if (y <= (keys[0] as number)) {
          out.a = BONE.pelvis;
          out.b = BONE.pelvis;
          out.w = 0;
          return;
        }
        for (let i = 0; i + 1 < keys.length; i++) {
          const y0 = keys[i] as number;
          const y1 = keys[i + 1] as number;
          if (y <= y1) {
            out.a = bones[i] as number;
            out.b = bones[i + 1] as number;
            out.w = (y - y0) / (y1 - y0);
            return;
          }
        }
        out.a = BONE.neck;
        out.b = BONE.neck;
        out.w = 0;
      },
    },
    mot,
  );

  // Shoulder blades and collarbones standing out; the pelvis's crests.
  const blade = (side: number): void =>
    ellipsoid(
      bd,
      [side * 0.075, neckY - 0.1, H.ribcage[1] * 0.78],
      [0.045, 0.065, 0.022],
      6,
      10,
      (_x, _y, _z, out) => out.copy(pal.skin).lerp(pal.rib, 0.25),
      { a: BONE.chest, b: BONE.chest, w: 0 },
      0,
      mot,
    );
  blade(-1);
  blade(1);
  for (const side of [-1, 1]) {
    cone(
      bd,
      [side * 0.015, neckY - 0.012, -H.shoulders[1] * 0.75],
      normalize3([side * 0.95, -0.04, 0.25]),
      S.shoulderHalfWidthM - 0.01,
      0.012,
      pal.rib,
      { a: BONE.chest, b: BONE.chest, w: 0 },
      mot,
    );
    ellipsoid(
      bd,
      [side * (S.hipHalfWidthM + 0.01), pelvisY + 0.025, -0.02],
      [H.knobR * 0.9, H.knobR * 0.8, H.knobR],
      5,
      8,
      (_x, _y, _z, out) => out.copy(pal.skin).lerp(pal.soot, 0.2),
      { a: BONE.pelvis, b: BONE.pelvis, w: 0 },
      0,
      mot,
    );
  }

  // --- neck, skull, jaw, teeth, eyes ----------------------------------------------------------
  loft(
    bd,
    {
      a: [0, neckY, 0],
      b: [0, headY + 0.02, 0],
      rings: 4,
      segments: 10,
      capA: 0,
      capB: 0,
      radius: (_t, _c2, s, out) => {
        out.rs = H.neckR;
        // The windpipe's ridge in front, the cords behind.
        out.rd = H.neckR * (s < 0 ? 1 + 0.12 * -s : 0.92);
      },
      color: (_t, _c2, _s, out) => out.copy(pal.skin).lerp(pal.soot, 0.1),
      skin: limbSkin(BONE.neck, BONE.chest, BONE.head, 0.3),
    },
    mot,
  );
  const sk = H.skull;
  const skullC: V3 = [0, headY + sk[1] * 0.8, -sk[2] * 0.3];
  const eyeY = skullC[1] + sk[1] * 0.05;
  const eyeZ = skullC[2] - sk[2] * 0.82;
  const eyeX = sk[0] * 0.42;
  ellipsoid(
    bd,
    skullC,
    sk,
    12,
    16,
    (x, y, z, out) => {
      out.copy(pal.skin);
      // Sunken sockets round the eyes, a sooty brow, a dark mouth under the snout.
      const ex = Math.abs(x) - 0.42;
      const sockets = Math.exp(-((ex * ex + (y - 0.05) ** 2) / 0.03)) * Math.max(0, -z);
      out.lerp(pal.soot, Math.min(1, sockets * 1.3));
      if (y < -0.45 && z < -0.2) out.lerp(pal.mouth, 0.8);
    },
    { a: BONE.head, b: BONE.head, w: 0 },
    0,
    mot,
    (p) => {
      // A long, jutting face: the front pushed forward below the brow, a heavy brow ridge,
      // hollow temples.
      if (p.z < 0) p.z *= 1 + 0.25 * Math.max(0, -p.y + 0.2);
      if (p.z < -0.5 && p.y > 0.05 && p.y < 0.45) p.z *= 1.06;
      p.x *= 1 - 0.18 * Math.max(0, 1 - Math.abs(p.y)) * Math.max(0, -p.z) * 0.8;
      // Sockets pressed in.
      const ex = Math.abs(p.x) - 0.42;
      const press = Math.exp(-((ex * ex + (p.y - 0.05) ** 2) / 0.02));
      if (p.z < 0) p.z *= 1 - 0.12 * press;
    },
  );
  const jw = H.jaw;
  const hinge = at(BONE.jaw);
  const jawC: V3 = [0, hinge[1] - jw[1] * 1.2, hinge[2] - jw[2] * 0.75];
  ellipsoid(
    bd,
    jawC,
    jw,
    6,
    12,
    (_x, y, _z, out) => {
      out.copy(pal.skin).lerp(pal.soot, 0.15);
      if (y > 0.35) out.lerp(pal.mouth, 0.85);
    },
    { a: BONE.jaw, b: BONE.jaw, w: 0 },
    0,
    mot,
    (p) => {
      // Narrowing to the chin.
      if (p.z < 0) p.x *= 1 - 0.35 * -p.z;
    },
  );
  const teeth = 8;
  for (let k = 0; k < teeth; k++) {
    const phi = lerp(-1.15, 1.15, k / (teeth - 1));
    const tx = Math.sin(phi) * jw[0] * 0.78;
    const tz = jawC[2] - Math.cos(phi) * jw[2] * 0.8;
    const long = 0.014 + 0.008 * (1 - Math.abs(phi));
    cone(
      bd,
      [tx, jawC[1] + jw[1] * 0.6, tz],
      [0, 1, 0],
      long,
      0.0042,
      pal.teeth,
      { a: BONE.jaw, b: BONE.jaw, w: 0 },
      0,
    );
    // The upper row hangs from the snout's underside.
    cone(
      bd,
      [Math.sin(phi) * sk[0] * 0.55, headY + 0.03, skullC[2] - Math.cos(phi) * sk[2] * 1.02],
      [0, -1, 0],
      long,
      0.0045,
      pal.teeth,
      { a: BONE.head, b: BONE.head, w: 0 },
      0,
    );
  }
  for (const side of [-1, 1]) {
    ellipsoid(
      bd,
      [side * eyeX, eyeY, eyeZ],
      [H.eyeR, H.eyeR, H.eyeR],
      5,
      8,
      (_x, _y, _z, out) => out.copy(pal.eye),
      { a: BONE.head, b: BONE.head, w: 0 },
      1,
      0,
    );
  }

  // --- legs ---------------------------------------------------------------------------------
  const legs = [
    [BONE.thighL, BONE.shinL, BONE.footL],
    [BONE.thighR, BONE.shinR, BONE.footR],
  ] as const;
  for (const [thigh, shin, foot] of legs) {
    const hip = at(thigh);
    const knee = at(shin);
    const ankle = at(foot);
    const side = Math.sign(hip[0]);
    loft(
      bd,
      tube(hip, knee, H.thighR, pal, 0, limbSkin(thigh, BONE.pelvis, shin, LIMB_BLEND), 0.04, 0.02),
      mot,
    );
    loft(
      bd,
      tube(knee, ankle, H.shinR, pal, 0.25, limbSkin(shin, thigh, foot, LIMB_BLEND), 0.01, 0.01),
      mot,
    );
    knob(bd, [knee[0], knee[1] + 0.01, knee[2] - 0.018], H.knobR, pal, shin, mot);
    knob(bd, [ankle[0], ankle[1] - 0.005, ankle[2] + 0.025], H.knobR * 0.7, pal, foot, mot);
    // The foot: long, splayed, clawed.
    const toe: V3 = [ankle[0] + side * 0.01, 0.018, ankle[2] - S.footM];
    loft(
      bd,
      tube(
        [ankle[0], ankle[1] - 0.02, ankle[2] + 0.02],
        toe,
        H.footR,
        pal,
        0.6,
        limbSkin(foot, shin, -1, 0.15),
        0.015,
        0.01,
      ),
      mot,
    );
    for (let k = -1; k <= 1; k++) {
      const a = (k * 16 * Math.PI) / 180;
      cone(
        bd,
        [toe[0] + k * 0.014, toe[1], toe[2] + 0.01],
        normalize3([Math.sin(a), -0.25, -Math.cos(a)]),
        0.055,
        0.007,
        pal.soot,
        { a: foot, b: foot, w: 0 },
        mot,
      );
    }
  }

  // --- arms ---------------------------------------------------------------------------------
  const arms = [
    [BONE.upperArmL, BONE.forearmL, BONE.handL],
    [BONE.upperArmR, BONE.forearmR, BONE.handR],
  ] as const;
  for (const [upper, fore, hand] of arms) {
    const shoulder = at(upper);
    const elbow = at(fore);
    const wrist = at(hand);
    loft(
      bd,
      tube(
        shoulder,
        elbow,
        H.upperArmR,
        pal,
        0,
        limbSkin(upper, BONE.chest, fore, LIMB_BLEND),
        0.03,
        0.01,
      ),
      mot,
    );
    loft(
      bd,
      tube(
        elbow,
        wrist,
        H.forearmR,
        pal,
        0.35,
        limbSkin(fore, upper, hand, LIMB_BLEND),
        0.01,
        0.005,
      ),
      mot,
    );
    knob(bd, [elbow[0], elbow[1] + 0.005, elbow[2] + 0.02], H.knobR * 0.9, pal, fore, mot);
    // A flat palm (thin across, wide front to back) and three long fingers splayed.
    const palmEnd: V3 = [wrist[0], wrist[1] - S.handM, wrist[2]];
    loft(
      bd,
      {
        a: wrist,
        b: palmEnd,
        rings: 3,
        segments: 8,
        capA: 0.01,
        capB: 0.008,
        radius: (_t, _c2, _s, out) => {
          out.rs = 0.014;
          out.rd = 0.03;
        },
        color: (_t, _c2, _s, out) => out.copy(pal.soot),
        skin: limbSkin(hand, fore, -1, 0.2),
      },
      mot,
    );
    for (let k = -1; k <= 1; k++) {
      const a = (k * H.fingerSplayDeg * Math.PI) / 180;
      const base: V3 = [palmEnd[0], palmEnd[1] + 0.005, palmEnd[2] + k * 0.018];
      const dir = normalize3([0, -Math.cos(a), Math.sin(a)]);
      loft(
        bd,
        {
          a: base,
          b: [
            base[0] + dir[0] * H.fingerM,
            base[1] + dir[1] * H.fingerM,
            base[2] + dir[2] * H.fingerM,
          ],
          rings: 3,
          segments: 5,
          capA: 0,
          capB: 0.004,
          radius: (tt, _c2, _s, out) => {
            out.rs = lerp(0.0085, 0.0035, tt);
            out.rd = out.rs;
          },
          color: (_t, _c2, _s, out) => out.copy(pal.soot),
          skin: (_t, out) => {
            out.a = hand;
            out.b = hand;
            out.w = 0;
          },
        },
        mot,
      );
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(bd.pos), 3));
  geometry.setAttribute('color', new BufferAttribute(Float32Array.from(bd.col), 3));
  geometry.setAttribute('_eye', new BufferAttribute(Float32Array.from(bd.eye), 1));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Uint16Array.from(bd.si), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(Float32Array.from(bd.sw), 4));
  const vertexCount = bd.pos.length / 3;
  geometry.setIndex(
    vertexCount > 65535
      ? new Uint32BufferAttribute(Uint32Array.from(bd.idx), 1)
      : new Uint16BufferAttribute(Uint16Array.from(bd.idx), 1),
  );
  geometry.computeVertexNormals();
  geometry.name = 'pishach-body';
  return { geometry, bind };
}

function normalize3(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** A limb tube from `a` to `b`, radii from → to, soot creeping in from `sootFrom` along it. */
function tube(
  a: V3,
  b: V3,
  r: readonly [number, number],
  pal: Palette,
  sootFrom: number,
  skin: (t: number, out: Skin) => void,
  capA: number,
  capB: number,
): LoftSpec {
  return {
    a,
    b,
    rings: LIMB_RINGS,
    segments: LIMB_SEGMENTS,
    capA,
    capB,
    radius: (t, _c, s, out) => {
      // Wasted: the muscle gone, a bulge only near the top; a tendon ridge behind.
      const base = lerp(r[0], r[1], t) * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 2)));
      out.rs = base;
      out.rd = base * (s > 0.6 ? 1.06 : 1);
    },
    color: (t, _c, _s, out) => {
      out.copy(pal.skin);
      if (sootFrom > 0) out.lerp(pal.soot, smooth(sootFrom, 1, t) * 0.85);
    },
    skin,
  };
}

function knob(bd: Builder, c: V3, r: number, pal: Palette, bone: number, mottle: number): void {
  ellipsoid(
    bd,
    c,
    [r, r * 0.9, r],
    5,
    8,
    (_x, _y, _z, out) => out.copy(pal.skin).lerp(pal.rib, 0.2),
    { a: bone, b: bone, w: 0 },
    0,
    mottle,
  );
}
