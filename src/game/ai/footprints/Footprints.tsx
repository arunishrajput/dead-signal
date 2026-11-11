import { FOOTPRINTS_TUNING } from '@content/tuning/footprints';
import type { SurfaceId } from '@content/world/surfaces';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { queryGroups } from '@engine/physics/groups';
import type { QualityStore } from '@engine/render/quality';
import { QUALITY_TIERS } from '@engine/render/quality';
import { useLevelEnv } from '@game/level/level-env';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useRef } from 'react';
import type { CreatureSim } from '../creature';
import type { GroundProbe } from './emitter';
import { createFootprintEmitter } from './emitter';
import { createFootprintMesh } from './footprint-mesh';
import type { FootprintsClock } from './footprints.system';
import { createFootprintsSystem } from './footprints.system';
import { createFootprintSurface } from './surface-rule';
import { createFootprintTrail, createFootprintView, footprintLifeS } from './trail';

export type FootprintsProps = {
  /** The creatures in play: prints are laid along the near ones' movement. */
  readonly creatures: () => readonly CreatureSim[];
  /**
   * The ground's surface under (x, z) in the open world, or null. With null in the open world the
   * prints read the level's world themselves (`createFootprintSurface`); test levels have none,
   * so no prints there unless debug says anywhere (`__DS__.footprints.anywhere(true)`).
   */
  readonly surfaceAt: ((x: number, z: number) => SurfaceId | null) | null;
  /** 0–1, how wet the ground is now (the weather's wetness). */
  readonly wetness: () => number;
  readonly quality: QualityStore;
};

const T = FOOTPRINTS_TUNING;
const GROUND = queryGroups(['WORLD_STATIC']);
/** Storage for the highest tier's cap; the active tier's cap limits the trail. */
const CAPACITY = Math.max(...QUALITY_TIERS.map((tier) => T.capByTier[tier]));
/** Ground steeper than this (normal's up component) holds no print. */
const MIN_NORMAL_Y = 0.5;

type Vec2 = readonly [number, number];

/**
 * The Chudail's backward footprints (P13.8, GDD §8.1 "Tell"; ARCHITECTURE §15): `ai.footprints`
 * (update, order 45) lays a print per step of every near creature's travel, toes pointing back
 * the way she came, where the ground takes one (mud, wet forest floor, grass and gravel; never a
 * road, a floor or rock: in the open world only the terrain's heightfield is printable ground),
 * and one mesh draws them all (no draw when there are none), fading over a few minutes, capped
 * per quality tier. Debug: `__DS__.footprints.{ trail(from, to, y?), clear(), stats(), age(s),
 * anywhere(on), list(n?) }`, `__DS__.state().footprints`.
 */
export function Footprints(props: FootprintsProps): ReactElement | null {
  const scheduler = useScheduler();
  const env = useLevelEnv();
  const scene = useThree((s) => s.scene);
  const { world: physics, rapier } = useRapier();
  // The mount passes fresh closures each render: read them through a ref, so a re-render doesn't
  // rebuild the trail.
  const latest = useRef(props);
  latest.current = props;
  const quality = props.quality;
  const world = env.world;

  useEffect(() => {
    const clock: FootprintsClock = { nowS: 0 };
    const capOf = (): number => T.capByTier[quality.getState().settings.tier];
    const trail = createFootprintTrail(CAPACITY, T.fade, capOf());
    const wetness = (): number => latest.current.wetness();
    const worldSurface = world ? createFootprintSurface(world, { wetness }) : null;
    let anywhere = false;
    const surfaceAt = (x: number, z: number): SurfaceId | null => {
      if (anywhere) return 'mud';
      const given = latest.current.surfaceAt ?? worldSurface;
      return given ? given(x, z) : null;
    };
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    const reach = T.probe.upM + T.probe.downM;
    const probe: GroundProbe = (x, yRef, z, out) => {
      ray.origin.x = x;
      ray.origin.y = yRef + T.probe.upM;
      ray.origin.z = z;
      const hit = physics.castRayAndGetNormal(ray, reach, true, undefined, GROUND);
      if (!hit) return false;
      // In the open world only the terrain takes prints: not a floor, a porch, a step or a rock.
      if (world && !anywhere && hit.collider.shapeType() !== rapier.ShapeType.HeightField) {
        return false;
      }
      if (hit.normal.y < MIN_NORMAL_Y) return false;
      out.y = ray.origin.y - hit.timeOfImpact;
      out.nx = hit.normal.x;
      out.ny = hit.normal.y;
      out.nz = hit.normal.z;
      return true;
    };
    const emitter = createFootprintEmitter({ trail, tuning: T, probe, surfaceAt, wetness });
    const prints = createFootprintMesh(CAPACITY, T);
    scene.add(prints.mesh);
    const system = createFootprintsSystem({
      creatures: () => latest.current.creatures(),
      emitter,
      trail,
      clock,
      draw: prints.sync,
    });
    const refresh = (): void => {
      trail.expire(clock.nowS);
      prints.sync(trail, clock.nowS);
    };
    const view = createFootprintView();
    const stats = () => ({
      live: trail.count,
      cap: trail.cap,
      emitted: emitter.stats.emitted,
      refused: { ...emitter.stats.refused },
      drawn: prints.drawn,
      nowS: clock.nowS,
      lifeS: footprintLifeS(T.fade),
    });
    const removers = [
      scheduler.register(system),
      quality.subscribe((state, previous) => {
        if (state.settings.tier === previous.settings.tier) return;
        trail.setCap(T.capByTier[state.settings.tier]);
        prints.sync(trail, clock.nowS);
      }),
      exposeDebug('footprints', {
        /** Lays a line of prints as if she walked it, wherever the ground takes them. */
        trail: (from: Vec2, to: Vec2, y?: number) => {
          const yRef = (x: number, z: number): number => y ?? world?.terrain.height(x, z) ?? 0;
          const laid = emitter.walkLine(
            from[0],
            from[1],
            to[0],
            to[1],
            T.debugSpeedMps,
            yRef,
            clock.nowS,
          );
          refresh();
          return laid;
        },
        clear: () => {
          trail.clear();
          emitter.reset();
          refresh();
        },
        stats,
        /** Pushes the prints' clock on (they age `seconds`). */
        age: (seconds: number) => {
          clock.nowS += Math.max(0, seconds);
          refresh();
          return stats();
        },
        /** Debug: every surface takes prints and any ground holds them (test levels). */
        anywhere: (on: boolean) => {
          anywhere = on;
        },
        /** The newest `n` prints. */
        list: (n = 8) => {
          const out = [];
          for (let i = Math.max(0, trail.count - n); i < trail.count; i++) {
            trail.read(i, view);
            out.push({
              pos: [view.x, view.y, view.z],
              normal: [view.nx, view.ny, view.nz],
              yawDeg: (view.yawRad * 180) / Math.PI,
              foot: view.foot === 0 ? 'left' : 'right',
              strength: view.strength,
              fade: trail.fadeAt(i, clock.nowS),
            });
          }
          return out;
        },
      }),
      exposeDebugState('footprints', stats),
    ];
    return () => {
      for (const remove of removers) remove();
      scene.remove(prints.mesh);
      prints.dispose();
    };
  }, [scheduler, scene, physics, rapier, world, quality]);

  return null;
}
