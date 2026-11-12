import type { ScareAction, ScareDef, ScarePlace } from '@content/schemas/scare.schema';

/**
 * The scare player's core (P14.3, GDD §9.1), pure: where a scare's things go round the player,
 * and its actions run in order, each after its delay. The effects (sounds, doors, figures…) are
 * the system's (`Scares.tsx`); tests fake them.
 */

export type Vec3 = { x: number; y: number; z: number };

/** The player as the scares see them: feet, facing (yaw 0 faces −z, positive turns left). */
export type ScareViewer = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad: number;
};

/** Bearing windows (radians off the player's facing) for each directional place. */
const WINDOWS: Record<'behind' | 'ahead' | 'side' | 'around', readonly [number, number]> = {
  // Straight back ± 25°: turning round faces it.
  behind: [Math.PI - 0.44, Math.PI + 0.44],
  // In front ± 18°: inside any field of view.
  ahead: [-0.31, 0.31],
  // 55–75° to either side: at the edge of the view.
  side: [0.96, 1.31],
  around: [0, Math.PI * 2],
};

/**
 * A point for a directional place (`behind`, `ahead`, `side`, `around`, `above`) at the place's
 * distance, at the player's feet height (`above` adds `heightM`); the caller snaps it to the
 * ground. Writes `out`; false for `door` and `radio` (the world finds those).
 */
export function placePoint(
  place: { readonly at: ScarePlace; readonly distanceM: readonly [number, number] },
  viewer: ScareViewer,
  rand: () => number,
  out: Vec3,
  heightM = 0,
): boolean {
  if (place.at === 'door' || place.at === 'radio') return false;
  const window = WINDOWS[place.at === 'above' ? 'around' : place.at];
  let off = window[0] + (window[1] - window[0]) * rand();
  if (place.at === 'side' && rand() < 0.5) off = -off;
  const bearing = viewer.yawRad + off;
  const [lo, hi] = place.distanceM;
  const d = lo + (hi - lo) * rand();
  // Forward for a yaw is (−sin, −cos).
  out.x = viewer.x - Math.sin(bearing) * d;
  out.z = viewer.z - Math.cos(bearing) * d;
  out.y = viewer.y + heightM;
  return true;
}

/** What a scare can do to the world; each says whether it could (a door near, a radio…). */
export type ScareEffects = {
  /** Resolves a scare's place to a point (directional, or the nearest door / radio); false if none. */
  locate(
    place: Extract<ScareAction, { place: unknown }>['place'],
    out: Vec3,
    heightM: number,
  ): boolean;
  sound(asset: string, at: Vec3, gain: number, falloff: 'near' | 'voice' | 'far'): void;
  ambience(shot: string): boolean;
  door(action: 'slam' | 'open', withinM: number): boolean;
  lights(radiusM: number, intervalS: number): boolean;
  lightning(distanceM: number): boolean;
  voice(line: string, at: Vec3): boolean;
  apparition(
    action: Extract<ScareAction, { kind: 'apparition' }>,
    at: Vec3,
    scareId: string,
  ): boolean;
  echoSteps(steps: number, waitS: number): boolean;
  object(model: string, at: Vec3, lifeS: number): boolean;
  creature(kind: 'chudail', at: Vec3): boolean;
  meta(action: Extract<ScareAction, { kind: 'meta' }>): boolean;
  /** The scare began: `scare:triggered` (its fear spike, its stinger). */
  began(def: ScareDef): void;
  rand(): number;
};

type Pending = { atS: number; scare: ScareDef; action: ScareAction; repeatLeft: number };

export type ScarePlayer = {
  /**
   * Starts a scare: false when it's unknown or its first action can't happen here (no door
   * near, no radio…), in which case nothing happens.
   */
  play(id: string): boolean;
  /** Runs the actions that are due (sim time). */
  update(dtS: number): void;
  /** Actions still waiting. */
  readonly pending: number;
  /** The scares that began, oldest first (the last 32). */
  readonly log: readonly string[];
};

export function createScarePlayer(scares: readonly ScareDef[], fx: ScareEffects): ScarePlayer {
  const byId = new Map(scares.map((s) => [s.id, s]));
  const queue: Pending[] = [];
  const log: string[] = [];
  const at: Vec3 = { x: 0, y: 0, z: 0 };
  let nowS = 0;

  /** One action now; false if it couldn't happen. */
  const run = (scare: ScareDef, a: ScareAction): boolean => {
    switch (a.kind) {
      case 'sound':
        if (!fx.locate(a.place, at, a.heightM)) return false;
        fx.sound(a.asset, at, a.gain, a.falloff);
        return true;
      case 'ambience':
        return fx.ambience(a.shot);
      case 'door':
        return fx.door(a.action, a.withinM);
      case 'lights':
        return fx.lights(a.radiusM, a.intervalS);
      case 'lightning': {
        const [lo, hi] = a.distanceM;
        return fx.lightning(lo + (hi - lo) * fx.rand());
      }
      case 'voice':
        return fx.locate(a.place, at, 0) && fx.voice(a.line, at);
      case 'apparition':
        return fx.locate(a.place, at, 0) && fx.apparition(a, at, scare.id);
      case 'echo-steps':
        return fx.echoSteps(a.steps, a.waitS);
      case 'object':
        return fx.locate(a.place, at, 0) && fx.object(a.model, at, a.lifeS);
      case 'creature':
        return fx.locate(a.place, at, 0) && fx.creature(a.creature, at);
      case 'meta':
        return fx.meta(a);
    }
  };

  const enqueue = (scare: ScareDef, action: ScareAction, atS: number, repeatLeft: number): void => {
    queue.push({ atS, scare, action, repeatLeft });
  };

  return {
    play(id) {
      const scare = byId.get(id);
      if (!scare) return false;
      const [first, ...rest] = scare.actions;
      if (!first) return false;
      // The first action decides whether the scare can happen here (unless it waits).
      if (first.delayS === 0) {
        if (!run(scare, first)) return false;
        if (first.kind === 'sound' && first.repeat > 1) {
          enqueue(scare, first, nowS + first.intervalS, first.repeat - 1);
        }
      } else {
        enqueue(scare, first, nowS + first.delayS, first.kind === 'sound' ? first.repeat : 1);
      }
      for (const a of rest) enqueue(scare, a, nowS + a.delayS, a.kind === 'sound' ? a.repeat : 1);
      fx.began(scare);
      log.push(scare.id);
      if (log.length > 32) log.shift();
      return true;
    },
    update(dtS) {
      nowS += dtS;
      for (let i = 0; i < queue.length; ) {
        const p = queue[i] as Pending;
        if (p.atS > nowS) {
          i++;
          continue;
        }
        queue.splice(i, 1);
        run(p.scare, p.action);
        if (p.action.kind === 'sound' && p.repeatLeft > 1) {
          enqueue(p.scare, p.action, p.atS + p.action.intervalS, p.repeatLeft - 1);
        }
      }
    },
    get pending() {
      return queue.length;
    },
    log,
  };
}
