import { LISTENER_PLACEMENTS } from '@content/listeners/placements';
import { POI_PREFABS } from '@content/pois';
import { LISTENERS_TUNING } from '@content/tuning/listeners';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { warmInPlace } from '@engine/render/precompile';
import type { QualityStore } from '@engine/render/quality';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import { useLevelEnv } from '@game/level/level-env';
import type { PlayerPose } from '@game/player/pose';
import type { Wards } from '@game/protections/wards';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { createCrowd } from './crowd';
import { createListenerRenderer } from './listener-renderer';
import { buildListenerSet } from './placement';

/** What the story (P15.5's Midnight Broadcast) and debug ask of the Listeners. */
export type ListenersApi = {
  /** Wakes them for the broadcast (they move while unobserved) or stills them. */
  setActive(on: boolean): void;
  readonly active: boolean;
};

export type ListenersProps = {
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  /** Diyas' circles hold them 6 m off (`wards.inside(x, z, 'listener')`). */
  readonly wards: Wards;
  readonly quality: QualityStore;
  /** The wet-cloth sheen follows `weather.uniforms.wetness`. */
  readonly weather: Weather;
  /** Moves the player (the grab's shunt, 30 m back into darkness): feet and facing. */
  readonly place: (x: number, y: number, z: number, yawDeg: number) => void;
  /** Where the API is published for the story and debug. */
  readonly port: { current: ListenersApi | null };
  readonly debug: boolean;
};

const T = LISTENERS_TUNING;
const listenersLog = log.logger('listeners');
/** Frames both shaders are drawn (parked if nothing's in view) before culling resumes. */
const WARM_FRAMES = 10;

/**
 * The Listeners (GDD §8.4; P14.6): the town's shades as two shader-instanced meshes (near bodies,
 * far low-poly ones), placed at the POIs and along the roads (`placement.ts`), heads turned to
 * the nearest radio. Mounted inside the open world's level (`LevelEnv`, Rapier).
 */
export function Listeners(props: ListenersProps): null {
  const { quality, weather } = props;
  const env = useLevelEnv();
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // The player's camera, pinned at mount (as the buildings' view test does).
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    const world = env.world;
    if (!world) return;
    const started = performance.now();
    const set = buildListenerSet({
      layout: world.layout,
      terrain: world.terrain,
      prefabs: POI_PREFABS,
      placements: LISTENER_PLACEMENTS,
      tuning: T,
      seed: world.spec.seed,
    });
    const crowd = createCrowd(set, T);
    const renderer = createListenerRenderer(
      T,
      weather.uniforms.wetness,
      quality.getState().settings.tier,
    );
    scene.add(renderer.group);
    // Both shaders build behind the loading screen, not when the first shade comes into view.
    const unwarm = warmInPlace(renderer.group, WARM_FRAMES, () => {
      renderer.warming = false;
    });
    const removers = [
      quality.subscribe((s, prev) => {
        if (s.settings.tier !== prev.settings.tier) renderer.setTier(s.settings.tier);
      }),
      scheduler.register({
        id: 'listeners.draw',
        // After the camera rig (update): this frame's view. Also while paused (menus show it).
        phase: 'lateUpdate',
        order: 46,
        enabled: true,
        update: () => renderer.update(camera, crowd),
      }),
      exposeDebugState('listeners', () => ({ count: crowd.count, ...renderer.stats() })),
      exposeDebug('listeners', {
        stats: () => ({ count: crowd.count, ...renderer.stats() }),
        list: (n = 10) =>
          Array.from({ length: Math.min(n, crowd.count) }, (_, i) => ({
            i,
            pos: [crowd.x[i], crowd.y[i], crowd.z[i]],
            face: crowd.face[i],
            head: crowd.head[i],
            pose: crowd.pose[i],
          })),
      }),
    ];
    listenersLog.info(
      `${crowd.count} Listeners, ${set.radios.length / 3} radios (${Math.round(performance.now() - started)} ms)`,
    );
    return () => {
      for (const remove of removers) remove();
      unwarm();
      renderer.dispose();
    };
  }, [env.world, scene, camera, scheduler, quality, weather]);
  return null;
}
