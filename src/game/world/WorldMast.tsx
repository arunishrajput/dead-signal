import { MAST_TUNING } from '@content/tuning/mast';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { warmInPlace } from '@engine/render/precompile';
import type { GameTime } from '@game/atmosphere/time';
import { isNightAt } from '@game/atmosphere/time';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { Vector3 } from 'three/webgpu';
import { createMastMeshes, mastBlink } from './mast-meshes';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

type WorldMastProps = {
  readonly world: OpenWorld;
  readonly time: GameTime;
  /** The fog the lights partly pierce. */
  readonly uniforms: WorldUniforms;
};

/**
 * The relay station's mast (P16.3, `content/tuning/mast.ts`): always in the scene, wherever its
 * POI's buildings are streamed, so its red lights blink over the valley every night (GDD §13: the
 * recurring eye). The lattice hides beyond `latticeM`. `world.mast` (lateUpdate): the blink, the
 * halos facing the eye, the lattice's distance cull. Debug: `__DS__.mast.hold(level | null)`,
 * `__DS__.state().mast`.
 */
export function WorldMast({ world, time, uniforms }: WorldMastProps): null {
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18): the halos face the player's eye.
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    const t = MAST_TUNING;
    const poi = world.layout.pois.find((p) => p.id === t.poi);
    if (!poi) return;
    const x = poi.position[0] + t.offsetM[0];
    const z = poi.position[1] + t.offsetM[1];
    const foot = new Vector3(x, world.terrain.height(x, z), z);
    const meshes = createMastMeshes(t, foot, uniforms.fog);
    scene.add(meshes.group);
    let elapsedS = 0;
    let level = 0;
    let held: number | null = null;
    // The lattice stays drawn until the warm-up has drawn it (P16.8: culled by distance from the
    // start, it compiled on first sight up on the ridge road, a 170 ms hitch on WebGL).
    let warm = false;
    const removers = [
      scheduler.register({
        id: 'world.mast',
        phase: 'lateUpdate',
        order: 46,
        enabled: true,
        update: (_ctx, dt) => {
          elapsedS += dt;
          level = held ?? mastBlink(t.lights, elapsedS, isNightAt(time.clock.minutes));
          meshes.setLevel(level);
          meshes.face(camera);
          const dx = camera.position.x - foot.x;
          const dz = camera.position.z - foot.z;
          meshes.lattice.visible = !warm || dx * dx + dz * dz < t.latticeM * t.latticeM;
        },
      }),
      exposeDebug('mast', {
        /** Holds the lights at a level (screenshots, tests), or lets them blink again (null). */
        hold: (v: number | null) => {
          held = v;
        },
      }),
      exposeDebugState('mast', () => ({
        foot: [foot.x, foot.y, foot.z],
        level,
        lattice: meshes.lattice.visible,
      })),
    ];
    // The lattice (the group's first mesh) is the sentinel: done once it has been drawn.
    const unwarm = warmInPlace(meshes.group, undefined, () => {
      warm = true;
    });
    return () => {
      for (const remove of removers) remove();
      unwarm();
      scene.remove(meshes.group);
      meshes.dispose();
    };
  }, [world, time, uniforms, scene, camera, scheduler]);
  return null;
}
