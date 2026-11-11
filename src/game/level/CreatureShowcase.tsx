import { CHUDAIL_TUNING } from '@content/creatures/chudail';
import type { CreatureShowcaseMode } from '@content/levels/creature';
import { CREATURE_SHOWCASE } from '@content/levels/creature';
import type { Vec3Tuple } from '@content/schemas/level.schema';
import type { PathPoint } from '@engine/ai/steering';
import { createMover, setPath, stepMover, yawToward } from '@engine/ai/steering';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { queryGroups } from '@engine/physics/groups';
import type { BodyAnimator } from '@game/ai/body/body-animator';
import type { GroundProbe } from '@game/ai/body/body-pose';
import { createBodyPose } from '@game/ai/body/body-pose';
import { ChudailBody } from '@game/ai/body/ChudailBody';
import type { PlayerPose } from '@game/player/pose';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { UniformNode } from 'three/webgpu';

const STATIC = queryGroups(['WORLD_STATIC']);
/** Ground rays start this far above her feet and reach this far down. */
const RAY_UP_M = 1.5;
const RAY_RANGE_M = 6;
const MODES: readonly CreatureShowcaseMode[] = ['creep', 'walk', 'run', 'sprint', 'crawl'];

type CreatureShowcaseProps = {
  readonly markers: Readonly<Record<string, Vec3Tuple>>;
  /** She looks at the player's eye by default. */
  readonly player: PlayerPose;
  readonly wetness: UniformNode<'float', number>;
};

/** The loop's corners: a rounded rectangle, near straight first (left to right as the player sees it). */
function loopPoints(cx: number, cz: number): PathPoint[] {
  const { halfXM, halfZM, cornerM, cornerPoints } = CREATURE_SHOWCASE.loop;
  const centres: readonly (readonly [number, number])[] = [
    [cx + halfXM - cornerM, cz + halfZM - cornerM],
    [cx + halfXM - cornerM, cz - halfZM + cornerM],
    [cx - halfXM + cornerM, cz - halfZM + cornerM],
    [cx - halfXM + cornerM, cz + halfZM - cornerM],
  ];
  const points: PathPoint[] = [];
  centres.forEach(([x, z], c) => {
    for (let i = 0; i < cornerPoints; i++) {
      const a = ((c + i / (cornerPoints - 1)) * Math.PI) / 2;
      points.push({ x: x + Math.sin(a) * cornerM, y: 0, z: z + Math.cos(a) * cornerM, link: null });
    }
  });
  return points;
}

/**
 * `?level=creature` (P13.5): the Chudail's body walking a loop at every speed in turn (creep,
 * walk, run, sprint, then the all-fours crawl), driven by a `Mover` (`engine/ai/steering`) with
 * her tuning, her feet on the level's ground (ray casts). Debug: `__DS__.creatureBody.{stats(),
 * mode(m | null), lookAt([x, y, z] | 'player' | null), wrongness(v | null), backward(on),
 * freeze(on)}`, `__DS__.state().creatureBody`.
 */
export function CreatureShowcase({
  markers,
  player,
  wetness,
}: CreatureShowcaseProps): ReactElement {
  const scheduler = useScheduler();
  const { world, rapier } = useRapier();
  const [pose] = useState(createBodyPose);
  const [port] = useState<{ current: BodyAnimator | null }>(() => ({ current: null }));
  const ground = useMemo((): GroundProbe => {
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    return (x, z) => {
      const from = pose.y + RAY_UP_M;
      ray.origin.x = x;
      ray.origin.y = from;
      ray.origin.z = z;
      const hit = world.castRay(ray, RAY_RANGE_M, true, undefined, STATIC);
      return hit ? from - hit.timeOfImpact : null;
    };
  }, [world, rapier, pose]);

  useEffect(() => {
    const centre = markers.loop ?? [0, 0, 0];
    const lap = loopPoints(centre[0], centre[2]);
    const laps = [...lap, ...lap, ...lap];
    const mover = createMover(laps.length);
    const start = lap[0] as PathPoint;
    const next = lap[1] as PathPoint;
    mover.x = start.x;
    mover.z = start.z;
    mover.yawRad = yawToward(next.x - start.x, next.z - start.z);
    setPath(mover, laps);
    pose.x = mover.x;
    pose.y = ground(mover.x, mover.z) ?? 0;
    pose.z = mover.z;
    pose.yawRad = mover.yawRad;
    let elapsedS = 0;
    let pinned: CreatureShowcaseMode | null = null;
    let mode: CreatureShowcaseMode = 'creep';
    let look: Vec3Tuple | 'player' | null = 'player';
    let wrongness: number | null = null;
    const lookAt = { x: 0, y: 0, z: 0 };
    const cycleS = CREATURE_SHOWCASE.cycle.reduce((s, c) => s + c.seconds, 0);

    const removers = [
      scheduler.register({
        id: 'creature.showcase',
        phase: 'update',
        order: 0,
        enabled: true,
        update: (_ctx, dtS) => {
          elapsedS += dtS;
          if (pinned) mode = pinned;
          else {
            let t = elapsedS % cycleS;
            const cycle = CREATURE_SHOWCASE.cycle;
            for (let i = 0; i < cycle.length; i++) {
              const c = cycle[i] as (typeof cycle)[number];
              mode = c.mode;
              if (t < c.seconds) break;
              t -= c.seconds;
            }
          }
          mover.mode = mode === 'crawl' ? 'sprint' : mode;
          // Keep going round: past one lap, restart the corners from where she is.
          if (mover.pathIndex >= lap.length) {
            const from = mover.pathIndex % lap.length;
            for (let i = 0; i < laps.length; i++)
              laps[i] = lap[(from + i) % lap.length] as PathPoint;
            setPath(mover, laps);
          }
          stepMover(CHUDAIL_TUNING.mover, mover, dtS);
          mover.y = ground(mover.x, mover.z) ?? mover.y;
          pose.x = mover.x;
          pose.y = mover.y;
          pose.z = mover.z;
          pose.yawRad = mover.yawRad;
          pose.speedMps = mover.speedMps;
          pose.gait = mode === 'crawl' ? 'crawl' : 'upright';
          pose.wrongness = wrongness ?? CREATURE_SHOWCASE.wrongness;
          if (look === 'player') {
            lookAt.x = player.x;
            lookAt.y = player.y + player.eyeM;
            lookAt.z = player.z;
            pose.lookAt = lookAt;
          } else if (look) {
            lookAt.x = look[0];
            lookAt.y = look[1];
            lookAt.z = look[2];
            pose.lookAt = lookAt;
          } else {
            pose.lookAt = null;
          }
        },
      }),
      exposeDebug('creatureBody', {
        stats: () => port.current?.stats() ?? null,
        mode: (m: CreatureShowcaseMode | null) => {
          if (m !== null && !MODES.includes(m)) throw new Error(`[creature] unknown mode ${m}`);
          pinned = m;
        },
        lookAt: (target: Vec3Tuple | 'player' | null) => {
          look = target;
        },
        wrongness: (v: number | null) => {
          wrongness = v;
        },
        backward: (on: boolean) => {
          if (port.current) port.current.options.backward = on;
        },
        freeze: (on: boolean) => {
          if (port.current) port.current.options.frozen = on;
        },
      }),
      exposeDebugState('creatureBody', () => ({
        ready: port.current !== null,
        mode,
        pinned,
        pos: [pose.x, pose.y, pose.z],
        yawDeg: (pose.yawRad * 180) / Math.PI,
        speedMps: pose.speedMps,
        gait: pose.gait,
        wrongness: pose.wrongness,
        body: port.current?.stats() ?? null,
      })),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [scheduler, markers, player, pose, ground, port]);

  return (
    <ChudailBody pose={pose} ground={ground} debugId="showcase" wetness={wetness} port={port} />
  );
}
