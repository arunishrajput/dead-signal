import { ROADSIDE_TUNING } from '@content/tuning/roadside';
import { STREETLIGHT_TUNING } from '@content/tuning/streetlights';
import { KALAGHAT_ROADSIDE } from '@content/world/roadside';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { FlickerProfile } from '@engine/render/flicker';
import type { LightManager, LocalLight } from '@engine/render/light-manager';
import { warmInPlace } from '@engine/render/precompile';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { planRoads } from './roads';
import { planRoadside } from './roadside';
import { createStreetlightMeshes, lampColor } from './streetlight-meshes';
import type { DieTowardOptions, StreetlightState } from './streetlights';
import { createStreetlightController, planStreetlights } from './streetlights';
import type { OpenWorld } from './world-level';

type WorldStreetlightsProps = {
  readonly world: OpenWorld;
  /** Where the lamps' lights are registered. */
  readonly lights: LightManager;
  readonly onReady: () => void;
};

const streetLog = log.logger('streetlights');

function flickerFor(state: StreetlightState): FlickerProfile {
  const f = STREETLIGHT_TUNING.flicker;
  if (state === 'failing') return { kind: 'failing', ...f.failing };
  if (state === 'buzz') return { kind: 'buzz', ...f.buzz };
  return { kind: 'steady' };
}

/**
 * The streetlights (P6.7): sodium lamps on bracket arms on the highway's poles at the junction and
 * into the bazaar (`planStreetlights`), drawn in three calls (`createStreetlightMeshes`), each a
 * lamp of the local light manager (shadowed where the tier allows). Dead lamps stay dark; failing
 * and buzzing ones flicker by their profile. The Director's controls: `dieToward` and `revive`.
 * Debug: `__DS__.state().streetlights`, `__DS__.streetlights.{dieToward(x?, z?), revive(), list()}`.
 */
export function WorldStreetlights({ world, lights, onReady }: WorldStreetlightsProps): null {
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18): the halos face the player's eye.
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    const started = performance.now();
    const roads = planRoads(world);
    const roadside = planRoadside(world, roads.milestones, KALAGHAT_ROADSIDE, ROADSIDE_TUNING);
    const lamps = planStreetlights(world, roadside.poles, STREETLIGHT_TUNING);
    const meshes = createStreetlightMeshes(lamps, STREETLIGHT_TUNING);
    scene.add(meshes.group);
    const t = STREETLIGHT_TUNING.light;
    const color = lampColor(STREETLIGHT_TUNING);
    const handles: LocalLight[] = lamps.map((lamp) => {
      const handle = lights.add({
        // Just under the glass, pointing down.
        position: [
          lamp.head[0],
          lamp.head[1] - STREETLIGHT_TUNING.head.sizeM[1] - 0.05,
          lamp.head[2],
        ],
        color,
        intensity: t.intensity,
        rangeM: t.rangeM,
        angle: (t.angleDeg * Math.PI) / 180,
        penumbra: t.penumbra,
        priority: t.priority,
        shadow: true,
        flicker: flickerFor(lamp.state),
        seed: lamp.seed,
      });
      if (lamp.state === 'dead') handle.setOn(false);
      return handle;
    });
    const controller = createStreetlightController(lamps, handles);
    const removers = [
      scheduler.register({
        id: 'world.streetlights',
        phase: 'lateUpdate',
        // After the light manager (40): the glass shows this frame's level.
        order: 45,
        enabled: true,
        update: (ctx, dt) => {
          if (!ctx.paused) controller.update(dt);
          for (let i = 0; i < handles.length; i++) meshes.setLevel(i, handles[i]?.level ?? 0);
          meshes.face(camera);
        },
      }),
      exposeDebugState('streetlights', () => ({
        lamps: lamps.length,
        lit: handles.filter((h) => h.level > 0.05).length,
        dead: lamps.filter((l) => l.state === 'dead').length,
        pending: controller.pending,
      })),
      exposeDebug('streetlights', {
        dieToward: (x?: number, z?: number, options?: DieTowardOptions) =>
          controller.dieToward(x ?? camera.position.x, z ?? camera.position.z, options),
        revive: () => controller.revive(),
        list: () => lamps.map((l, i) => [l.state, ...l.head, handles[i]?.level ?? 0]),
      }),
    ];
    // Not frustum-culled until drawn a few times: the materials compile behind the loading screen.
    const unwarm = warmInPlace(meshes.group);
    streetLog.info(`${lamps.length} streetlights (${Math.round(performance.now() - started)} ms)`);
    onReady();
    return () => {
      for (const remove of removers) remove();
      unwarm();
      for (const h of handles) h.remove();
      scene.remove(meshes.group);
      meshes.dispose();
    };
  }, [world, lights, scene, camera, scheduler, onReady]);
  return null;
}
