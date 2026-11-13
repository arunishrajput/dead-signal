import type { ListenersTuning } from '@content/tuning/listeners';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { PlayerPose } from '@game/player/pose';
import type { Ward, Wards } from '@game/protections/wards';
import type { Crowd } from './crowd';
import { addListener, turnHead } from './crowd';
import type { ListenerRendererStats } from './listener-renderer';
import type { ListenersStats } from './listeners.system';
import type { ListenerSet } from './placement';
import { faceToward } from './placement';

/**
 * The Listeners' debug hooks (P14.6): `__DS__.listeners.{ active(on?), stats(), stress(n, o?),
 * reset(), list(n, from?), ward(x?, z?, radiusM?), unward(id) }` and `state().listeners`.
 * `stress` adds shades in a fan before the player (or behind) for the budget tests; `ward` lights
 * a debug diya's circle (no flame, no expiry) for the ward test.
 */

export type FanOptions = {
  /** Behind the player instead of before. */
  readonly behind?: boolean;
  /** The nearest row's distance, m. */
  readonly fromM?: number;
  /** Half the fan's angle, degrees. */
  readonly spreadDeg?: number;
  /** Between neighbours in a row and between rows, m. */
  readonly spacingM?: number;
};

const FAN = { fromM: 4, spreadDeg: 30, spacingM: 1.3 } as const;

/**
 * `n` spots (x, z pairs) in rows of arcs before the player at (px, pz) facing `yawRad` (the pose's
 * convention: 0 faces −z), nearest row first, each row filled from its middle out.
 */
export function fanSpots(
  n: number,
  px: number,
  pz: number,
  yawRad: number,
  o: FanOptions = {},
): Float32Array {
  const out = new Float32Array(Math.max(0, n) * 2);
  const from = o.fromM ?? FAN.fromM;
  const spread = ((o.spreadDeg ?? FAN.spreadDeg) * Math.PI) / 180;
  const spacing = o.spacingM ?? FAN.spacingM;
  const facing = yawRad + (o.behind ? Math.PI : 0);
  let k = 0;
  for (let row = 0; k < n; row++) {
    const r = from + row * spacing;
    // An odd count a `spacing` apart along the arc, from the middle out: right, left, right…
    const side = Math.floor((spread * r) / spacing);
    const step = spacing / r;
    for (let j = 0; j <= side * 2 && k < n; j++) {
      const m = j === 0 ? 0 : Math.ceil(j / 2) * (j % 2 === 1 ? -1 : 1);
      const a = facing + m * step;
      out[k * 2] = px - Math.sin(a) * r;
      out[k * 2 + 1] = pz - Math.cos(a) * r;
      k++;
    }
  }
  return out;
}

/** Puts the crowd back as placed (drops `stress`'s additions). */
export function resetCrowd(crowd: Crowd, set: ListenerSet, tuning: ListenersTuning): void {
  crowd.count = set.count;
  crowd.x.set(set.x);
  crowd.y.set(set.y);
  crowd.z.set(set.z);
  crowd.face.set(set.face);
  crowd.pose.set(set.pose);
  crowd.scale.set(set.scale);
  crowd.variant.set(set.variant);
  crowd.wakes.set(set.wakes);
  crowd.groundX.set(set.x);
  crowd.groundZ.set(set.z);
  for (let i = 0; i < crowd.count; i++) turnHead(crowd, i, tuning);
}

export type ListenersDebugDeps = {
  readonly crowd: Crowd;
  readonly set: ListenerSet;
  readonly tuning: ListenersTuning;
  readonly pose: PlayerPose;
  readonly wards: Wards;
  readonly diyaRadiusM: number;
  readonly ground: (x: number, z: number) => number;
  readonly active: () => boolean;
  readonly setActive: (on: boolean) => void;
  readonly behaviour: () => ListenersStats;
  readonly renderer: () => ListenerRendererStats;
};

export function exposeListenersDebug(d: ListenersDebugDeps): () => void {
  const { crowd, tuning, pose } = d;
  let wardN = 0;
  const stats = () => {
    const b = d.behaviour();
    const r = d.renderer();
    return {
      count: crowd.count,
      active: b.active,
      /** Drawn this frame (near and far, each once). */
      visible: r.shown,
      inView: b.inView,
      observed: b.observed,
      moving: b.moving,
      raysLastFrame: b.raysLastFrame,
      drawCalls: r.drawCalls,
      near: r.near,
      far: r.far,
      triangles: r.triangles,
      grabs: b.grabs,
      lastShunt: b.lastShunt,
    };
  };
  const removers = [
    exposeDebugState('listeners', stats),
    exposeDebug('listeners', {
      active: (on?: boolean) => {
        if (on !== undefined) d.setActive(on);
        return d.active();
      },
      stats,
      /** `n` more standing in a fan before the player (or behind); returns their index range. */
      stress: (n: number, o: FanOptions = {}) => {
        const from = crowd.count;
        const spots = fanSpots(n, pose.x, pose.z, pose.yawRad, o);
        for (let k = 0; k < n; k++) {
          const x = spots[k * 2] ?? 0;
          const z = spots[k * 2 + 1] ?? 0;
          const face = faceToward(x, z, pose.x, pose.z);
          addListener(crowd, tuning, x, d.ground(x, z), z, face, (k * 0.618034) % 1);
        }
        return { from, to: crowd.count };
      },
      reset: () => {
        resetCrowd(crowd, d.set, tuning);
        return crowd.count;
      },
      list: (n = 10, from = 0) =>
        Array.from({ length: Math.max(0, Math.min(n, crowd.count - from)) }, (_, k) => {
          const i = from + k;
          return {
            i,
            pos: [crowd.x[i], crowd.y[i], crowd.z[i]],
            face: crowd.face[i],
            head: crowd.head[i],
            pose: crowd.pose[i],
            wakes: crowd.wakes[i] === 1,
            inView: crowd.inView[i] === 1,
            seen: crowd.seen[i] === 1,
            moving: crowd.moving[i] === 1,
          };
        }),
      /** A debug diya's circle (default: at the player's feet); returns its id. */
      ward: (x = pose.x, z = pose.z, radiusM = d.diyaRadiusM) => {
        const ward: Ward = {
          id: `listeners-debug-${++wardN}`,
          source: 'diya',
          shape: { kind: 'circle', x, z, radiusM },
          against: ['pishach', 'listener'],
          endsAtS: Number.POSITIVE_INFINITY,
        };
        d.wards.add(ward);
        return ward.id;
      },
      unward: (id: string) => d.wards.end(id) !== null,
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
