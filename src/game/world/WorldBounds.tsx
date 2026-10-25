import { BOUNDS_TUNING } from '@content/tuning/bounds';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebugState } from '@engine/debug/ds';
import { COLLISION } from '@engine/physics/groups';
import type { Collider } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import { FogExp2 } from 'three/webgpu';
import { boundsFogDensity, createBoundsMonitor } from './bounds';
import type { OpenWorld } from './world-level';

type WorldBoundsProps = {
  readonly world: OpenWorld;
  readonly pose: PlayerPose;
  readonly events: GameEventBus;
  /** The fog's colour (the level's background, so the far terrain fades into the sky). */
  readonly fogColor: string;
  /** Where to recover to before the player has stood anywhere safe. */
  readonly spawn: readonly [number, number, number];
};

/**
 * The open world's bounds (P4.8, GDD §6.1). Soft: a distance fog (`scene.fog`, also hiding the
 * terrain's load edge until P7's fog) that thickens toward the playable edge; the edge factor is
 * there for P9's radio static. Hard: four invisible walls on the playable square (plus the steep
 * rim). Recovery: outside the square or under the ground, the player is sent back to the last safe
 * spot (`player:out-of-bounds`). Debug: `__DS__.state().bounds`.
 */
export function WorldBounds(props: WorldBoundsProps): null {
  const { world, pose, events, fogColor, spawn } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  const { world: physics, rapier } = useRapier();

  useEffect(() => {
    const tuning = BOUNDS_TUNING;
    const edge = world.layout.playableHalfExtentM;
    const { bottomM, heightM, thicknessM } = tuning.wall;
    const half = thicknessM / 2;
    const centreY = bottomM + heightM / 2;
    const walls: Collider[] = [];
    // Walls just outside the edge, long enough to close the corners.
    for (const [x, z, hx, hz] of [
      [edge + half, 0, half, edge + thicknessM],
      [-edge - half, 0, half, edge + thicknessM],
      [0, edge + half, edge + thicknessM, half],
      [0, -edge - half, edge + thicknessM, half],
    ] as const) {
      walls.push(
        physics.createCollider(
          rapier.ColliderDesc.cuboid(hx, heightM / 2, hz)
            .setTranslation(x, centreY, z)
            .setCollisionGroups(COLLISION.worldStatic),
        ),
      );
    }

    const previousFog = scene.fog;
    const fog = new FogExp2(fogColor, tuning.fogDensity);
    scene.fog = fog;

    const monitor = createBoundsMonitor({
      playableM: edge,
      tuning,
      groundHeight: world.terrain.height,
      fallback: spawn,
    });
    const removers = [
      scheduler.register({
        id: 'world.bounds',
        phase: 'update',
        enabled: true,
        update: (_ctx, dtS) => {
          const out = monitor.update(pose.x, pose.y, pose.z, dtS);
          fog.density = boundsFogDensity(monitor.state.edge, tuning);
          if (out) {
            events.emit('player:out-of-bounds', {
              pos: { x: pose.x, y: pose.y, z: pose.z },
              recoverTo: out.recoverTo,
              reason: out.reason,
            });
          }
        },
      }),
      exposeDebugState('bounds', () => ({
        edge: monitor.state.edge,
        insideM: monitor.state.insideM,
        fogDensity: fog.density,
        lastSafe: [monitor.state.lastSafe.x, monitor.state.lastSafe.y, monitor.state.lastSafe.z],
        recoveries: monitor.state.recoveries,
      })),
    ];
    return () => {
      for (const remove of removers) remove();
      if (scene.fog === fog) scene.fog = previousFog;
      removeColliders(physics, walls);
    };
  }, [world, pose, events, fogColor, spawn, scheduler, scene, physics, rapier]);

  return null;
}
