/**
 * Centripetal Catmull-Rom splines sampled into dense polylines (roads, rivers). Centripetal
 * parametrization (α = 0.5; Yuksel, Schaefer & Keyser 2011) never forms cusps or self-intersections
 * within a segment, unlike the uniform kind on unevenly spaced control points.
 */

/** A dense polyline in the x–z plane. */
export type Polyline = {
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Arc length from the start, per point. */
  readonly s: Float64Array;
  /** Position along the control points, per point: `i + t` within control segment i. */
  readonly u: Float64Array;
  /** Number of points. */
  readonly count: number;
  readonly lengthM: number;
};

type Point = readonly number[];

const EPSILON = 1e-6;

/** Knot spacing |b − a|^α, kept above zero so repeated control points don't divide by zero. */
function knot(ax: number, az: number, bx: number, bz: number, alpha: number): number {
  return Math.max(EPSILON, Math.hypot(bx - ax, bz - az) ** alpha);
}

/**
 * Samples the centripetal Catmull-Rom spline through `points` (`[x, z, …]`; extra components are
 * ignored) at roughly `spacingM`. The curve passes through every control point; the ends use
 * mirrored phantom points, so it starts and ends heading along the first and last segments.
 */
export function catmullRom(points: readonly Point[], spacingM: number, alpha = 0.5): Polyline {
  if (points.length < 2) throw new Error('[spline] needs at least two points');
  const px = points.map((p) => p[0] ?? 0);
  const pz = points.map((p) => p[1] ?? 0);
  const n = points.length;
  const at = (i: number, axis: readonly number[]): number => {
    if (i < 0) return 2 * (axis[0] ?? 0) - (axis[1] ?? 0);
    if (i >= n) return 2 * (axis[n - 1] ?? 0) - (axis[n - 2] ?? 0);
    return axis[i] ?? 0;
  };

  const xs: number[] = [];
  const zs: number[] = [];
  const us: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const x0 = at(i - 1, px);
    const z0 = at(i - 1, pz);
    const x1 = at(i, px);
    const z1 = at(i, pz);
    const x2 = at(i + 1, px);
    const z2 = at(i + 1, pz);
    const x3 = at(i + 2, px);
    const z3 = at(i + 2, pz);
    const t0 = 0;
    const t1 = t0 + knot(x0, z0, x1, z1, alpha);
    const t2 = t1 + knot(x1, z1, x2, z2, alpha);
    const t3 = t2 + knot(x2, z2, x3, z3, alpha);
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / spacingM));
    // The last segment also emits its end point.
    const last = i === n - 2 ? steps : steps - 1;
    for (let k = 0; k <= last; k++) {
      const f = k / steps;
      const t = t1 + (t2 - t1) * f;
      // Barry–Goldman pyramid for the non-uniform Catmull-Rom.
      const a1x = ((t1 - t) * x0 + (t - t0) * x1) / (t1 - t0);
      const a1z = ((t1 - t) * z0 + (t - t0) * z1) / (t1 - t0);
      const a2x = ((t2 - t) * x1 + (t - t1) * x2) / (t2 - t1);
      const a2z = ((t2 - t) * z1 + (t - t1) * z2) / (t2 - t1);
      const a3x = ((t3 - t) * x2 + (t - t2) * x3) / (t3 - t2);
      const a3z = ((t3 - t) * z2 + (t - t2) * z3) / (t3 - t2);
      const b1x = ((t2 - t) * a1x + (t - t0) * a2x) / (t2 - t0);
      const b1z = ((t2 - t) * a1z + (t - t0) * a2z) / (t2 - t0);
      const b2x = ((t3 - t) * a2x + (t - t1) * a3x) / (t3 - t1);
      const b2z = ((t3 - t) * a2z + (t - t1) * a3z) / (t3 - t1);
      xs.push(((t2 - t) * b1x + (t - t1) * b2x) / (t2 - t1));
      zs.push(((t2 - t) * b1z + (t - t1) * b2z) / (t2 - t1));
      us.push(i + f);
    }
  }
  return polylineOf(xs, zs, us);
}

/** The polyline straight through `points` (no smoothing), with `u` = the point index. */
export function straightPolyline(points: readonly Point[]): Polyline {
  return polylineOf(
    points.map((p) => p[0] ?? 0),
    points.map((p) => p[1] ?? 0),
    points.map((_, i) => i),
  );
}

function polylineOf(xs: readonly number[], zs: readonly number[], us: readonly number[]): Polyline {
  const count = xs.length;
  const x = Float64Array.from(xs);
  const z = Float64Array.from(zs);
  const u = Float64Array.from(us);
  const s = new Float64Array(count);
  for (let i = 1; i < count; i++) {
    s[i] =
      (s[i - 1] ?? 0) + Math.hypot((x[i] ?? 0) - (x[i - 1] ?? 0), (z[i] ?? 0) - (z[i - 1] ?? 0));
  }
  return { x, z, s, u, count, lengthM: s[count - 1] ?? 0 };
}

/** The nearest point on a polyline (see `nearestOnPolyline`). */
export type PolylineHit = {
  /** Distance from the query point. */
  distanceM: number;
  /** Segment index (from point `segment` to `segment + 1`) and the fraction along it. */
  segment: number;
  t: number;
  /** Arc length at the nearest point. */
  s: number;
};

/** Brute-force nearest point on `line` to (x, z), written into `out`. Fine for tools and tests. */
export function nearestOnPolyline(
  line: Polyline,
  x: number,
  z: number,
  out: PolylineHit,
): PolylineHit {
  out.distanceM = Number.POSITIVE_INFINITY;
  for (let i = 0; i < line.count - 1; i++) {
    const ax = line.x[i] ?? 0;
    const az = line.z[i] ?? 0;
    const dx = (line.x[i + 1] ?? 0) - ax;
    const dz = (line.z[i + 1] ?? 0) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
    const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
    if (d < out.distanceM) {
      out.distanceM = d;
      out.segment = i;
      out.t = t;
      out.s = (line.s[i] ?? 0) + t * ((line.s[i + 1] ?? 0) - (line.s[i] ?? 0));
    }
  }
  return out;
}

/** A point along a polyline (see `pointOnPolyline`). */
export type PolylinePoint = {
  x: number;
  z: number;
  /** Unit direction of travel there. */
  dirX: number;
  dirZ: number;
};

/** The point `s` metres along `line` (clamped to its ends), written into `out`. */
export function pointOnPolyline(line: Polyline, s: number, out: PolylinePoint): PolylinePoint {
  const target = Math.min(line.lengthM, Math.max(0, s));
  let i = 0;
  while (i < line.count - 2 && (line.s[i + 1] ?? 0) < target) i++;
  const ax = line.x[i] ?? 0;
  const az = line.z[i] ?? 0;
  const dx = (line.x[i + 1] ?? ax) - ax;
  const dz = (line.z[i + 1] ?? az) - az;
  const len = Math.hypot(dx, dz);
  const t = len > 0 ? (target - (line.s[i] ?? 0)) / len : 0;
  out.x = ax + dx * t;
  out.z = az + dz * t;
  out.dirX = len > 0 ? dx / len : 1;
  out.dirZ = len > 0 ? dz / len : 0;
  return out;
}
