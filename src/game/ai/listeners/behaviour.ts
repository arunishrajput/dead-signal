import type { ListenersTuning } from '@content/tuning/listeners';
import type { Ward, Wards } from '@game/protections/wards';
import type { Crowd } from './crowd';
import { turnHead } from './crowd';
import { faceToward, POSE_LIE, POSE_SIT, POSE_STAND } from './placement';

/**
 * The broadcast's crowd behaviour (P14.6, GDD §8.4), pure: the Listeners system
 * (`listeners.system.ts`) runs these three passes a frame while they're awake, with the frustum,
 * the sight rays, the ground and the clock passed in.
 *
 * 1. `markView`: who is in the view frustum (cheap, every awake one in range). One newly in view
 *    counts as observed until a ray has tested it.
 * 2. `testSight`: sight rays to the head, then the chest, round-robin over those in view, under a
 *    ray budget; untested ones keep their last result.
 * 3. `moveCrowd`: the unobserved step toward the player (`stepListener`) under a time slice; each
 *    catches up on the time it missed (up to `maxStepS`). Returns one within reach: the grab.
 *
 * Observed = in view and (untested or seen). Seen ones don't move; neither do those beyond
 * `move.rangeM` or that never wake (the mandir's).
 */

/** How many shades are stepped between looks at the clock. */
const CLOCK_EVERY = 16;

/** The wards' queries the crowd asks (diyas' circles; lines, should any hold Listeners back). */
export type WardQuery = Pick<Wards, 'inside' | 'crosses' | 'list'>;

/** The cursors that carry over from frame to frame. */
export type CrowdCursors = { ray: number; move: number };

export function createCursors(): CrowdCursors {
  return { ray: 0, move: 0 };
}

/** Wakes the crowd (or stills it): nobody moves until looked at afresh. */
export function resetObservation(crowd: Crowd, nowS: number): void {
  crowd.inView.fill(0);
  crowd.seen.fill(0);
  crowd.tested.fill(0);
  crowd.moving.fill(0);
  crowd.steppedS.fill(nowS);
}

/**
 * Pass 1: the frustum. Marks `inView` (forgetting the ray's verdict of one that left the view)
 * and `moving` (awake, in range, not observed); returns how many are in view. Those not moving
 * have their clock held, so they never leap when they start.
 */
export function markView(
  crowd: Crowd,
  px: number,
  pz: number,
  nowS: number,
  inFrustum: (i: number) => boolean,
  t: ListenersTuning,
): number {
  const range = t.move.rangeM;
  const sightM = t.observe.maxDistanceM;
  let inView = 0;
  for (let i = 0; i < crowd.count; i++) {
    if (crowd.wakes[i] === 0) {
      crowd.moving[i] = 0;
      continue;
    }
    const d = Math.hypot((crowd.x[i] ?? 0) - px, (crowd.z[i] ?? 0) - pz);
    if (d > range) {
      crowd.inView[i] = 0;
      crowd.tested[i] = 0;
      crowd.moving[i] = 0;
      crowd.steppedS[i] = nowS;
      continue;
    }
    if (d > sightM || !inFrustum(i)) {
      crowd.inView[i] = 0;
      crowd.tested[i] = 0;
      crowd.seen[i] = 0;
    } else if (crowd.inView[i] === 0) {
      crowd.inView[i] = 1;
      crowd.tested[i] = 0;
    }
    const observed = crowd.inView[i] === 1 && (crowd.tested[i] === 0 || crowd.seen[i] === 1);
    if (crowd.inView[i] === 1) inView++;
    crowd.moving[i] = observed ? 0 : 1;
    if (observed) crowd.steppedS[i] = nowS;
  }
  return inView;
}

/** The heights a sight ray aims at over shade `i`'s feet: [head, chest], by its pose and scale. */
export function sightHeights(
  crowd: Crowd,
  i: number,
  t: ListenersTuning,
  out: [number, number],
): [number, number] {
  const s = crowd.scale[i] ?? 1;
  const pose = crowd.pose[i];
  const body = t.body;
  if (pose === POSE_LIE) {
    // On its back on a charpai: everything at about the same height.
    out[0] = body.lieM + 0.1 * s;
    out[1] = body.lieM + 0.05 * s;
  } else {
    // Seated, the body above the hips drops by the thigh's length (less the seat's lift).
    const drop = pose === POSE_SIT ? body.hipM - body.kneeM - body.seatLiftM : 0;
    out[0] = (t.observe.headM - drop) * s;
    out[1] = (t.observe.chestM - drop) * s;
  }
  return out;
}

const _heights: [number, number] = [0, 0];

/**
 * Pass 2: sight rays (`blocked(i, heightM)`: is the line from the eye to shade `i` at that height
 * over its feet blocked?), the head first, then the chest, round-robin over those in view, at most
 * `budget` rays. Returns the rays cast. A shade the budget runs out on is tested first next frame.
 */
export function testSight(
  crowd: Crowd,
  cursors: CrowdCursors,
  budget: number,
  nowS: number,
  blocked: (i: number, heightM: number) => boolean,
  t: ListenersTuning,
): number {
  const n = crowd.count;
  if (n === 0 || budget <= 0) return 0;
  let rays = 0;
  let i = cursors.ray % n;
  for (let visited = 0; visited < n; visited++) {
    if (crowd.inView[i] === 1) {
      if (rays >= budget) break;
      sightHeights(crowd, i, t, _heights);
      rays++;
      let seen = !blocked(i, _heights[0]);
      if (!seen) {
        if (rays >= budget) break;
        rays++;
        seen = !blocked(i, _heights[1]);
      }
      crowd.tested[i] = 1;
      crowd.seen[i] = seen ? 1 : 0;
      crowd.moving[i] = seen ? 0 : 1;
      if (seen) crowd.steppedS[i] = nowS;
    }
    i = (i + 1) % n;
  }
  cursors.ray = i;
  return rays;
}

/** The first circle holding Listeners back that (x, z) is inside, or null. */
export function wardCircleAt(wards: WardQuery, x: number, z: number): Ward | null {
  for (const w of wards.list()) {
    if (w.shape.kind !== 'circle' || !w.against.includes('listener')) continue;
    if (Math.hypot(x - w.shape.x, z - w.shape.z) < w.shape.radiusM) return w;
  }
  return null;
}

/** May a shade step from (x0, z0) to (x1, z1)? Not into a circle, not across a line. */
function free(wards: WardQuery, x0: number, z0: number, x1: number, z1: number): boolean {
  return !wards.inside(x1, z1, 'listener') && !wards.crosses(x0, z0, x1, z1, 'listener');
}

/**
 * One unobserved step for shade `i` toward the player at (px, pz) over `dt`: no nearer than
 * `stopM`, never into a diya's circle (it slides round the edge, or waits there with the player
 * inside), backed out to
 * the edge if one was lit on top of it. A shade that moves stands up, faces the player, keeps to
 * the ground (`ground(x, z)`, looked up again every `groundResampleM`) and turns its head to its
 * radio. Returns its distance to the player after the step.
 */
export function stepListener(
  crowd: Crowd,
  i: number,
  dt: number,
  px: number,
  pz: number,
  t: ListenersTuning,
  wards: WardQuery,
  ground: (x: number, z: number) => number,
): number {
  const x0 = crowd.x[i] ?? 0;
  const z0 = crowd.z[i] ?? 0;
  let x = x0;
  let z = z0;
  // A diya lit on top of it: out to the edge of its light.
  const over = wardCircleAt(wards, x, z);
  if (over && over.shape.kind === 'circle') {
    const c = over.shape;
    const rx = x - c.x;
    const rz = z - c.z;
    const r = Math.hypot(rx, rz);
    const out = c.radiusM + t.ward.marginM;
    // Exactly at the flame: out the way it faces the player from, or any way.
    const ux = r > 1e-6 ? rx / r : (x - px) / (Math.hypot(x - px, z - pz) || 1);
    const uz = r > 1e-6 ? rz / r : (z - pz) / (Math.hypot(x - px, z - pz) || 1);
    x = c.x + ux * out;
    z = c.z + uz * out;
  }
  const dx = px - x;
  const dz = pz - z;
  const d = Math.hypot(dx, dz);
  const room = d - t.move.stopM;
  if (room > 1e-4 && dt > 0) {
    const step = Math.min(t.move.speedMps * dt, room);
    const ux = dx / d;
    const uz = dz / d;
    let nx = x + ux * step;
    let nz = z + uz * step;
    if (!free(wards, x, z, nx, nz)) {
      const circle = wardCircleAt(wards, nx, nz);
      nx = x;
      nz = z;
      // The player inside the circle: wait at its edge. Beyond it: round the edge, the way the
      // player lies.
      if (circle && circle.shape.kind === 'circle') {
        const c = circle.shape;
        if (Math.hypot(px - c.x, pz - c.z) >= c.radiusM) {
          const rx = x - c.x;
          const rz = z - c.z;
          const r = Math.hypot(rx, rz) || 1;
          const tx = -rz / r;
          const tz = rx / r;
          const way = ux * tx + uz * tz >= 0 ? 1 : -1;
          const sx = x + way * tx * step;
          const sz = z + way * tz * step;
          if (free(wards, x, z, sx, sz)) {
            nx = sx;
            nz = sz;
          }
        }
      }
    }
    x = nx;
    z = nz;
  }
  if (x !== x0 || z !== z0) {
    crowd.x[i] = x;
    crowd.z[i] = z;
    crowd.pose[i] = POSE_STAND;
    crowd.face[i] = faceToward(x, z, px, pz);
    const gx = crowd.groundX[i] ?? x;
    const gz = crowd.groundZ[i] ?? z;
    if (Math.hypot(x - gx, z - gz) >= t.move.groundResampleM || over) {
      crowd.y[i] = ground(x, z);
      crowd.groundX[i] = x;
      crowd.groundZ[i] = z;
    }
    turnHead(crowd, i, t);
  }
  return Math.hypot(px - x, pz - z);
}

/** The player as the crowd sees them (feet). */
export type CrowdTarget = { readonly x: number; readonly y: number; readonly z: number };

/**
 * Pass 3: steps every moving shade, round-robin from where the last frame's slice ended, until
 * `sliceMs` of `clock()` (ms) is spent (checked every few shades). Each steps the sim time it has
 * waited, at most `maxStepS`. Returns the first that ended within reach of the player (and at
 * about their height), or −1.
 */
export function moveCrowd(
  crowd: Crowd,
  cursors: CrowdCursors,
  nowS: number,
  player: CrowdTarget,
  t: ListenersTuning,
  wards: WardQuery,
  ground: (x: number, z: number) => number,
  clock: () => number,
): number {
  const n = crowd.count;
  if (n === 0) return -1;
  const started = clock();
  let reached = -1;
  let stepped = 0;
  let i = cursors.move % n;
  for (let visited = 0; visited < n; visited++) {
    if (crowd.moving[i] === 1) {
      if (stepped > 0 && stepped % CLOCK_EVERY === 0 && clock() - started > t.move.sliceMs) break;
      const dt = Math.min(nowS - (crowd.steppedS[i] ?? nowS), t.move.maxStepS);
      crowd.steppedS[i] = nowS;
      const d = stepListener(crowd, i, dt, player.x, player.z, t, wards, ground);
      stepped++;
      if (
        reached < 0 &&
        d <= t.grab.reachM &&
        Math.abs((crowd.y[i] ?? 0) - player.y) <= t.grab.maxHeightDiffM
      ) {
        reached = i;
      }
    }
    i = (i + 1) % n;
  }
  cursors.move = i;
  return reached;
}
