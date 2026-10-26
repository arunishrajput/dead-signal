import { PARTICLES_TUNING } from '@content/tuning/particles';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { createDrips } from '@engine/render/drips';
import type { Mist } from '@engine/render/mist';
import { createMist, planMistCards } from '@engine/render/mist';
import { createMotes } from '@engine/render/motes';
import type { Volumetrics } from '@engine/render/post/volumetric';
import type { QualityStore } from '@engine/render/quality';
import { QUALITY_PRESETS } from '@engine/render/quality';
import type { Shelters } from '@engine/render/shelters';
import type { OpenWorld } from '@game/world/world-level';
import type { WorldUniforms } from '@game/world/world-uniforms';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { uniform } from 'three/tsl';
import type { Weather } from './weather';

type AmbientParticlesProps = {
  readonly weather: Weather;
  readonly shelters: Shelters;
  /** The torch and lamps light the dust and the drips. */
  readonly volumetrics: Volumetrics;
  readonly quality: QualityStore;
  /** An open world's: the night, the fog (its colour tints, its layer thickens the mist), wind. */
  readonly uniforms: WorldUniforms | null;
  /** The open world (its river gets the mist), or null in a test level. */
  readonly world: OpenWorld | null;
  /** A test level's ambient light (linear RGB × intensity) for the dust and drips. */
  readonly ambient: readonly [number, number, number];
};

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Ambient particles (P7.7): fireflies on clear nights in the open world, dust motes in shelters
 * (seen in the torch's beam), drips from shelters' eaves while the world is wet, and low mist over
 * the open world's river. One render-phase system after the rain updates them; each draws nothing
 * while it has nothing to show. Debug: `__DS__.state().particles`, `__DS__.particles.visible(on)`.
 */
export function AmbientParticles(props: AmbientParticlesProps): null {
  const { weather, shelters, volumetrics, quality, uniforms, world, ambient } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  const viewportHeight = useRef(0);
  viewportHeight.current = useThree((s) => s.size.height);
  // Pinned at mount (ARCHITECTURE §18 default-camera rule).
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    const tuning = PARTICLES_TUNING;
    const capacity = QUALITY_PRESETS.ultra.particles;
    const lights = volumetrics.lights;
    const fog = uniforms?.fog;
    const firefliesOut = uniform(0);
    const dripping = uniform(0);
    const mistAmount = uniform(0);
    const fireflies = uniforms
      ? createMotes(tuning.fireflies, { amount: firefliesOut, shelters, fog }, capacity.fireflies)
      : null;
    const dust = createMotes(
      tuning.dust,
      { amount: uniform(1), shelters, lights, fog },
      capacity.dust,
    );
    const drips = createDrips(
      tuning.drips,
      { amount: dripping, rain: weather.uniforms.rain, shelters, lights },
      capacity.drips,
    );
    const channel = world?.terrain.channels[0];
    let mist: Mist | null = null;
    if (channel && uniforms) {
      // A fixed seed: the same sheets every visit.
      let seed = 0x6d157;
      const random = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const plan = planMistCards(
        { x: channel.line.x, z: channel.line.z, y: channel.beds, count: channel.line.count },
        tuning.mist,
        random,
      );
      mist = createMist(tuning.mist, plan, { amount: mistAmount });
    }
    const meshes = [fireflies?.mesh, dust.mesh, drips.mesh, mist?.mesh].filter(
      (m) => m !== undefined,
    );
    scene.add(...meshes);
    const applyTier = (): void => {
      const p = quality.getState().settings.particles;
      fireflies?.setCount(p.fireflies);
      dust.setCount(p.dust);
      drips.setCapacity(p.drips);
      mist?.setLayers(p.mistLayers);
    };
    applyTier();
    const update = { camera, dtS: 0, viewportHeightPx: 0, windX: 0, windZ: 0 };
    const removers = [
      quality.subscribe((state, previous) => {
        if (state.settings.particles !== previous.settings.particles) applyTier();
      }),
      scheduler.register({
        id: 'atmosphere.particles',
        phase: 'render',
        order: -29,
        enabled: true,
        update: (ctx, dt) => {
          const w = weather.values;
          update.dtS = ctx.paused ? 0 : dt;
          update.viewportHeightPx = viewportHeight.current;
          const night = uniforms?.night.value ?? 0;
          if (uniforms) {
            const f = tuning.fireflies;
            const cloudy = 1 + (f.cloudyShare - 1) * w.cloudCover;
            firefliesOut.value =
              night * cloudy * (1 - smoothstep(f.rainCut[0], f.rainCut[1], w.rain));
            const d = uniforms.wind.uniforms.direction.value;
            const strength = uniforms.wind.settings.strength;
            update.windX = d.x * strength;
            update.windZ = d.y * strength;
            const tint = uniforms.fog.color.value;
            dust.ambient.value.copy(tint);
            drips.ambient.value.copy(tint);
            mist?.ambient.value.copy(tint);
          } else {
            dust.ambient.value.set(ambient[0], ambient[1], ambient[2]);
            drips.ambient.value.set(ambient[0], ambient[1], ambient[2]);
          }
          const m = tuning.mist;
          mistAmount.value =
            Math.min(1, m.base + m.perFogLayer * w.fogLayer) *
            (m.dayShare + (1 - m.dayShare) * night);
          const d = tuning.drips;
          dripping.value = smoothstep(d.wetFrom, d.wetTo, weather.uniforms.wetness.value);
          fireflies?.update(update);
          dust.update(update);
          drips.update(update);
          mist?.update(update);
        },
      }),
      exposeDebugState('particles', () => ({
        fireflies: fireflies?.count ?? 0,
        firefliesOut: firefliesOut.value,
        dust: dust.count,
        drips: drips.spots,
        dripping: dripping.value,
        mist: mist ? mistAmount.value : null,
      })),
      exposeDebug('particles', {
        /** Shows or hides every kind (screenshots, timing). */
        visible: (on: boolean) => {
          for (const mesh of meshes) mesh.visible = on;
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      scene.remove(...meshes);
      fireflies?.dispose();
      dust.dispose();
      drips.dispose();
      mist?.dispose();
    };
  }, [weather, shelters, volumetrics, quality, uniforms, world, ambient, scheduler, scene, camera]);
  return null;
}
