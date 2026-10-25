/**
 * Wires and extruded profiles for roadside furniture (P5.7). Pure geometry: arrays in, arrays
 * out, no three.js.
 */

export type Point3 = readonly [number, number, number];

/**
 * A hanging wire from `a` to `b`, `segments` + 1 points: the chord with a parabolic sag of
 * `sagM` at mid-span (a catenary is within a few millimetres of it at a 3% sag).
 */
export function sagPoints(a: Point3, b: Point3, sagM: number, segments: number): Float32Array {
  const n = Math.max(1, Math.floor(segments));
  const out = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out[i * 3] = a[0] + (b[0] - a[0]) * t;
    out[i * 3 + 1] = a[1] + (b[1] - a[1]) * t - sagM * 4 * t * (1 - t);
    out[i * 3 + 2] = a[2] + (b[2] - a[2]) * t;
  }
  return out;
}

/** A tube as centres plus unit offsets, so a shader can choose its radius (e.g. by distance). */
export type Tube = {
  /** Each ring vertex's centre (the wire's point), 3 floats per vertex. */
  readonly centers: Float32Array;
  /** Each ring vertex's unit direction out from the centre. */
  readonly offsets: Float32Array;
  readonly indices: Uint32Array;
};

/**
 * A closed tube with `sides` vertices per ring along `points` (3 floats each), rings square to
 * the path: one axis horizontal (the path × up), the other perpendicular to both.
 */
export function tubeAlong(points: Float32Array, sides: number): Tube {
  const n = points.length / 3;
  const centers = new Float32Array(n * sides * 3);
  const offsets = new Float32Array(n * sides * 3);
  const indices = new Uint32Array(Math.max(0, n - 1) * sides * 6);
  for (let i = 0; i < n; i++) {
    const prev = Math.max(0, i - 1);
    const next = Math.min(n - 1, i + 1);
    let tx = (points[next * 3] ?? 0) - (points[prev * 3] ?? 0);
    let ty = (points[next * 3 + 1] ?? 0) - (points[prev * 3 + 1] ?? 0);
    let tz = (points[next * 3 + 2] ?? 0) - (points[prev * 3 + 2] ?? 0);
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    // side = t × up = (−tz, 0, tx), normalised; up' = side × t.
    let sx = -tz;
    let sz = tx;
    const sl = Math.hypot(sx, sz) || 1;
    sx /= sl;
    sz /= sl;
    const ux = -sz * ty;
    const uy = sz * tx - sx * tz;
    const uz = sx * ty;
    for (let k = 0; k < sides; k++) {
      const angle = (k / sides) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const v = (i * sides + k) * 3;
      centers[v] = points[i * 3] ?? 0;
      centers[v + 1] = points[i * 3 + 1] ?? 0;
      centers[v + 2] = points[i * 3 + 2] ?? 0;
      offsets[v] = sx * c + ux * s;
      offsets[v + 1] = uy * s;
      offsets[v + 2] = sz * c + uz * s;
    }
  }
  let w = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k;
      const b = i * sides + ((k + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      indices.set([a, c, b, b, c, d], w);
      w += 6;
    }
  }
  return { centers, offsets, indices };
}

/** A 2D profile point across the path: `[out, up]` in metres (out along the given side vector). */
export type ProfilePoint = readonly [number, number];

export type Extrusion = {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** u: metres along the path; v: metres along the profile. */
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
};

/**
 * Sweeps an open `profile` along a path: `points` (3 floats each) with a horizontal unit `sides`
 * vector per point (2 floats: x, z) that the profile's `out` axis follows; `up` is +y. Normals
 * come from the profile's segments (smoothed at its joints), pointing to the profile's left as
 * it's walked (flip the profile's order to flip them).
 */
export function extrudeAlong(
  points: Float32Array,
  sides: Float32Array,
  profile: readonly ProfilePoint[],
): Extrusion {
  const n = points.length / 3;
  const m = profile.length;
  const positions = new Float32Array(n * m * 3);
  const normals = new Float32Array(n * m * 3);
  const uvs = new Float32Array(n * m * 2);
  const indices = new Uint32Array(Math.max(0, n - 1) * Math.max(0, m - 1) * 6);
  // Profile normals in 2D (out, up), smoothed at joints; and the arc length along it.
  const pn: [number, number][] = [];
  const pv: number[] = [];
  let arc = 0;
  for (let j = 0; j < m; j++) {
    const [o0, u0] = profile[Math.max(0, j - 1)] ?? [0, 0];
    const [o1, u1] = profile[Math.min(m - 1, j + 1)] ?? [0, 0];
    const dl = Math.hypot(o1 - o0, u1 - u0) || 1;
    // Left of the walking direction (d) in the (out, up) plane: (−d.up, d.out).
    pn.push([-(u1 - u0) / dl, (o1 - o0) / dl]);
    if (j > 0) {
      const [pa, pb] = profile[j - 1] ?? [0, 0];
      const [qa, qb] = profile[j] ?? [0, 0];
      arc += Math.hypot(qa - pa, qb - pb);
    }
    pv.push(arc);
  }
  let along = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      along += Math.hypot(
        (points[i * 3] ?? 0) - (points[(i - 1) * 3] ?? 0),
        (points[i * 3 + 1] ?? 0) - (points[(i - 1) * 3 + 1] ?? 0),
        (points[i * 3 + 2] ?? 0) - (points[(i - 1) * 3 + 2] ?? 0),
      );
    }
    const sx = sides[i * 2] ?? 1;
    const sz = sides[i * 2 + 1] ?? 0;
    for (let j = 0; j < m; j++) {
      const [out, up] = profile[j] ?? [0, 0];
      const v = i * m + j;
      positions[v * 3] = (points[i * 3] ?? 0) + sx * out;
      positions[v * 3 + 1] = (points[i * 3 + 1] ?? 0) + up;
      positions[v * 3 + 2] = (points[i * 3 + 2] ?? 0) + sz * out;
      const [no, nu] = pn[j] ?? [0, 1];
      normals[v * 3] = sx * no;
      normals[v * 3 + 1] = nu;
      normals[v * 3 + 2] = sz * no;
      uvs[v * 2] = along;
      uvs[v * 2 + 1] = pv[j] ?? 0;
    }
  }
  let w = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      const b = a + 1;
      const c = a + m;
      const d = c + 1;
      indices.set([a, b, c, b, d, c], w);
      w += 6;
    }
  }
  return { positions, normals, uvs, indices };
}
