import { RAIN_TUNING } from '@content/tuning/rain';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { queryGroups } from '@engine/physics/groups';
import type { Volumetrics } from '@engine/render/post/volumetric';
import type { QualityStore } from '@engine/render/quality';
import { QUALITY_PRESETS } from '@engine/render/quality';
import { createRain } from '@engine/render/rain';
import type { Shelters } from '@engine/render/shelters';
import { useRenderer } from '@engine/render/useRenderer';
import type { WorldUniforms } from '@game/world/world-uniforms';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useRef, useState } from 'react';
import type { OtherWorld } from './other-world';
import type { Weather } from './weather';

type WeatherRainProps = {
  readonly weather: Weather;
  readonly shelters: Shelters;
  /** The torch and lamps make the drops glint. */
  readonly volumetrics: Volumetrics;
  readonly quality: QualityStore;
  /** The open world's: the fog (far drops fade), the wind (drift) and the sky tint. */
  readonly uniforms: WorldUniforms | null;
  /** The Other Kalaghat (P15.5): its rain rises. */
  readonly other?: OtherWorld;
  /** A test level's ambient light (linear RGB × intensity) for the drops' tint. */
  readonly ambient: readonly [number, number, number];
};

/** Splashes land where a ray from the top of the rain box hits something solid. */
const GROUND = queryGroups(['WORLD_STATIC', 'WORLD_DYNAMIC']);
const CAST_RANGE_M = 60;

/** A small LCG: the splashes' scatter needs no quality, only speed and no allocation. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * The rain (P7.4) in every level: drops round the camera and splashes where they land, as heavy
 * as the weather's `rain`, none under a shelter. Runs in the render phase before the post
 * pipeline (the camera has moved for the frame); stops falling while paused. Debug:
 * `__DS__.state().rain`, `__DS__.rain.visible(on)`.
 */
export function WeatherRain(props: WeatherRainProps): null {
  const { weather, shelters, volumetrics, quality, uniforms, ambient, other } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Read each frame without rebuilding the rain on a resize.
  const viewportHeight = useRef(0);
  viewportHeight.current = useThree((s) => s.size.height);
  // Pinned at mount (ARCHITECTURE §18 default-camera rule).
  const [camera] = useState(useThree((s) => s.camera));
  const { world, rapier } = useRapier();
  const renderer = useRenderer();

  useEffect(() => {
    const capacity = QUALITY_PRESETS.ultra.rain;
    const rain = createRain(
      RAIN_TUNING,
      {
        intensity: weather.uniforms.rain,
        shelters,
        lights: volumetrics.lights,
        fog: uniforms?.fog,
      },
      capacity,
    );
    const applyTier = (): void => {
      const { drops, splashes } = quality.getState().settings.rain;
      rain.setCounts(drops, splashes);
    };
    applyTier();
    scene.add(rain.drops, rain.splashes);
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    const groundAt = (x: number, z: number, fromY: number): number | null => {
      ray.origin.x = x;
      ray.origin.y = fromY;
      ray.origin.z = z;
      const hit = world.castRay(ray, CAST_RANGE_M, true, undefined, GROUND);
      return hit ? fromY - hit.timeOfImpact : null;
    };
    const random = lcg(0x5eed);
    const update = {
      camera,
      dtS: 0,
      windX: 0,
      windZ: 0,
      groundAt,
      random,
      viewportHeightPx: viewportHeight.current,
      fall: 1,
    };
    const removers = [
      quality.subscribe((state, previous) => {
        if (state.settings.rain !== previous.settings.rain) applyTier();
      }),
      scheduler.register({
        id: 'weather.rain',
        phase: 'render',
        order: -30,
        enabled: true,
        update: (ctx, dt) => {
          if (uniforms) {
            const { wind } = uniforms;
            const d = wind.uniforms.direction.value;
            const strength = wind.settings.strength * RAIN_TUNING.windDriftMps;
            update.windX = d.x * strength;
            update.windZ = d.y * strength;
            rain.ambient.value.copy(uniforms.fog.color.value);
          } else {
            update.windX = 0;
            update.windZ = 0;
            rain.ambient.value.set(ambient[0], ambient[1], ambient[2]);
          }
          update.dtS = ctx.paused ? 0 : dt;
          // The Other Kalaghat's rain rises (1 falling … −1 rising).
          update.fall = 1 - 2 * (other?.value ?? 0);
          update.viewportHeightPx = viewportHeight.current;
          rain.update(update);
        },
      }),
      exposeDebugState('rain', () => ({
        ...rain.stats(),
        intensity: weather.uniforms.rain.value,
        sheltered: shelters.covers(camera.position.x, camera.position.y, camera.position.z),
        visible: rain.drops.visible,
      })),
      exposeDebug('rain', {
        /** Shows or hides the drops and splashes (screenshots, timing). */
        visible: (on: boolean) => {
          rain.drops.visible = on;
          rain.splashes.visible = on;
        },
        /** The drops' (or splashes') generated shaders: TSL debugging. */
        shader: (which: 'drops' | 'splashes' = 'drops') =>
          renderer.debug.getShaderAsync(
            scene,
            camera,
            which === 'drops' ? rain.drops : rain.splashes,
          ),
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      scene.remove(rain.drops, rain.splashes);
      rain.dispose();
    };
  }, [
    weather,
    shelters,
    volumetrics,
    quality,
    uniforms,
    ambient,
    other,
    scheduler,
    scene,
    camera,
    world,
    rapier,
    renderer,
  ]);
  return null;
}
