import type { PoiPrefab } from '@content/schemas/prefab.schema';

/**
 * Ground the POIs' buildings stand on (P10.3): each building's footprint and each free slab
 * (porches, platforms) as an oriented rectangle in world x/z, grouped per POI under a bounding
 * circle. Read from the prefabs, so it's known before anything is built: the grass field clears
 * it (blades grew up through ground floors). Pure; `inside` is allocation-free.
 */

/** An oriented rectangle: centre, unit axis along its local x, and half extents. */
export type GroundRect = {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
  readonly hx: number;
  readonly hz: number;
};

export type PoiGround = {
  readonly cx: number;
  readonly cz: number;
  readonly radiusM: number;
  readonly rects: readonly GroundRect[];
};

export type GroundMask = {
  readonly pois: readonly PoiGround[];
  /** Whether (x, z) lies on a building footprint or slab (grown by the margin). */
  inside(x: number, z: number): boolean;
};

type Placed = {
  readonly id: string;
  readonly position: readonly [number, number];
  readonly yawDeg: number;
};

const RAD = Math.PI / 180;

/**
 * A local rectangle [0, w] × [0, d] placed at (px, pz) turned by `yaw` (radians, about +y as
 * `Matrix4.makeRotationY`: local +x → (cos, −sin), +z → (sin, cos)), then the whole POI frame.
 */
function rect(
  poi: Placed,
  px: number,
  pz: number,
  yaw: number,
  w: number,
  d: number,
  marginM: number,
): GroundRect {
  const py = poi.yawDeg * RAD;
  // The rectangle's centre in POI space, then in the world.
  const lx = px + (w / 2) * Math.cos(yaw) + (d / 2) * Math.sin(yaw);
  const lz = pz - (w / 2) * Math.sin(yaw) + (d / 2) * Math.cos(yaw);
  const a = py + yaw;
  return {
    cx: poi.position[0] + lx * Math.cos(py) + lz * Math.sin(py),
    cz: poi.position[1] - lx * Math.sin(py) + lz * Math.cos(py),
    ux: Math.cos(a),
    uz: -Math.sin(a),
    hx: w / 2 + marginM,
    hz: d / 2 + marginM,
  };
}

export function createGroundMask(
  pois: readonly Placed[],
  prefabs: Readonly<Record<string, PoiPrefab | undefined>>,
  marginM: number,
): GroundMask {
  const out: PoiGround[] = [];
  for (const poi of pois) {
    const prefab = prefabs[poi.id];
    if (!prefab) continue;
    const rects: GroundRect[] = [];
    for (const b of prefab.buildings) {
      const [w, d] = b.footprint;
      rects.push(rect(poi, b.position[0], b.position[2], b.yawDeg * RAD, w, d, marginM));
    }
    for (const p of prefab.pieces) {
      if (p.spec.kind !== 'slab') continue;
      const { width, depth } = p.spec;
      rects.push(rect(poi, p.position[0], p.position[2], p.yawDeg * RAD, width, depth, marginM));
    }
    if (rects.length === 0) continue;
    const [cx, cz] = poi.position;
    let radiusM = 0;
    for (const r of rects) {
      radiusM = Math.max(radiusM, Math.hypot(r.cx - cx, r.cz - cz) + Math.hypot(r.hx, r.hz));
    }
    out.push({ cx, cz, radiusM, rects });
  }
  return {
    pois: out,
    inside(x, z) {
      for (const g of out) {
        const gx = x - g.cx;
        const gz = z - g.cz;
        if (gx * gx + gz * gz > g.radiusM * g.radiusM) continue;
        for (const r of g.rects) {
          const dx = x - r.cx;
          const dz = z - r.cz;
          // Local x along (ux, uz), local z along (−uz, ux) (the +z axis turned the same way).
          if (Math.abs(dx * r.ux + dz * r.uz) <= r.hx && Math.abs(-dx * r.uz + dz * r.ux) <= r.hz) {
            return true;
          }
        }
      }
      return false;
    },
  };
}
