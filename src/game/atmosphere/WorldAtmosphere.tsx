import { ATMOSPHERE_TUNING } from '@content/tuning/atmosphere';
import { CALENDAR } from '@content/world/calendar';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import { celestialPole, siderealAngle } from '@engine/render/celestial';
import type { QualityStore } from '@engine/render/quality';
import type { SkyUniforms } from '@engine/render/tsl/sky';
import {
  createSkyMesh,
  createSkyUniforms,
  createSkyView,
  preethamCoefficients,
  skyEnvironmentNode,
} from '@engine/render/tsl/sky';
import { useRenderer } from '@engine/render/useRenderer';
import type { WorldUniforms } from '@game/world/world-uniforms';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { HemisphereLight, Matrix4, Vector3 } from 'three/webgpu';
import { useStore } from 'zustand';
import type { AmbientVolume, AmbientVolumes } from './ambient-volumes';
import type { AtmosphereState } from './atmosphere';
import { createAtmosphere } from './atmosphere';
import type { KeyLight } from './key-light';
import { createKeyLight } from './key-light';
import type { GameTime } from './time';

type WorldAtmosphereProps = {
  readonly time: GameTime;
  /** The open world's shared uniforms (the clouds drift with the wind). */
  readonly uniforms: WorldUniforms;
  /** Cascades, shadow map size and reach of the key light. */
  readonly quality: QualityStore;
  /** Interiors that dim the fill and the environment while the camera is inside (P10). */
  readonly ambient: AmbientVolumes;
  /** The post pipeline's exposure multiplier: fixed per time band, never from the picture. */
  readonly exposure: { value: number };
};

const _pole = new Vector3();
const _rotation = new Matrix4();

type Preetham = Parameters<typeof preethamCoefficients>[3];

/** Copies the atmosphere's state into the sky's uniforms (`coeffs` writes into the β uniforms). */
function applySky(s: AtmosphereState, sky: SkyUniforms, coeffs: Preetham, minutes: number): void {
  sky.sunDirection.value.copy(s.sun);
  sky.moonDirection.value.copy(s.moon);
  preethamCoefficients(s.sun.y, ATMOSPHERE_TUNING.preetham, 1, coeffs);
  sky.sunE.value = coeffs.sunE;
  sky.dayIntensity.value = s.day;
  sky.zenith.value.copy(s.zenith);
  sky.horizon.value.copy(s.horizon);
  sky.twilightGlow.value.copy(s.glow);
  sky.stars.value = s.stars * ATMOSPHERE_TUNING.stars.intensity;
  sky.moonColor.value.copy(s.moonDisc);
  sky.moonHalo.value.copy(s.moonHalo);
  sky.cloudLightDirection.value.copy(s.keyDirection);
  sky.cloudLight.value.copy(s.cloudLight);
  sky.cloudAmbient.value.copy(s.cloudAmbient);
  // World → star space: undo the sky's turn about the pole since day 0.
  celestialPole(CALENDAR.latitudeDeg, _pole);
  _rotation.makeRotationAxis(_pole, -siderealAngle(minutes));
  sky.starRotation.value.setFromMatrix4(_rotation);
}

/**
 * The open world's time-of-day look (P6.2–P6.5): the sky, the key light (sun or moon, cascaded
 * shadows), the hemisphere fill, the sky as every material's environment (dimmed with the fill
 * inside ambient volumes), the fog colour and (P6.5) exposure, all from one atmosphere state
 * recomputed every frame from the clock.
 * Its system runs in `lateUpdate`, so scrubbing the time while paused still updates the view.
 * Debug: `__DS__.state().atmosphere`, `__DS__.sky.{cover(v), environment(v), visible(on), redraw(on)}`,
 * `__DS__.ambient.{add(volume), count()}`, the Sky panel folder.
 */
export function WorldAtmosphere(props: WorldAtmosphereProps): null {
  const { time, uniforms, quality, ambient, exposure } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18 default-camera rule): the cascades follow the player's eye.
  const [camera] = useState(useThree((s) => s.camera));
  const renderer = useRenderer();
  const [atmosphere] = useState(createAtmosphere);
  const shadows = useStore(quality, (s) => s.settings.shadows);
  // The key light is replaced on a tier change; the per-frame system reads the current one.
  const keyLight = useRef<KeyLight | null>(null);
  useEffect(() => {
    const key = createKeyLight(scene, camera, shadows);
    keyLight.current = key;
    return () => {
      if (keyLight.current === key) keyLight.current = null;
      key.dispose();
    };
  }, [scene, camera, shadows]);

  useEffect(() => {
    const sky = createSkyUniforms();
    const tuning = ATMOSPHERE_TUNING;
    sky.mieDirectionalG.value = tuning.preetham.mieDirectionalG;
    sky.cloudCover.value = tuning.clouds.cover;
    const options = {
      moonRadiusDeg: tuning.moon.radiusDeg,
      starDensity: tuning.stars.density,
      starGrid: tuning.stars.grid,
      cloudScaleM: tuning.clouds.scaleM,
    };
    const view = createSkyView(sky, options, tuning.skyView);
    const mesh = createSkyMesh(sky, options, view.texture);
    // The fill from the sky above and the ground below (colours carry the intensity).
    const hemisphere = new HemisphereLight(0xffffff, 0xffffff, 1);
    hemisphere.name = 'sky-fill';
    scene.add(hemisphere);
    // The sky itself lights and reflects in every material (P6.4): its smooth view, mipmapped.
    const previousEnvironment = scene.environmentNode;
    scene.environmentNode = skyEnvironmentNode(view.texture);
    const inside = { ambient: 1, environment: 1 };
    let environment: number = tuning.environment;
    let drawView = true;
    scene.add(mesh);
    const { state } = atmosphere;
    const coeffs: Preetham = {
      sunE: 0,
      betaR: sky.betaR.value,
      betaM: sky.betaM.value,
      sunDisc: sky.sunDisc.value,
    };
    const wind = uniforms.wind.uniforms.direction.value;
    const removers = [
      scheduler.register({
        id: 'atmosphere.update',
        phase: 'lateUpdate',
        enabled: true,
        update: (ctx, dt) => {
          const minutes = time.clock.minutes;
          atmosphere.update(minutes);
          applySky(state, sky, coeffs, minutes);
          keyLight.current?.update(state.keyDirection, state.keyLight);
          hemisphere.color.setRGB(state.hemiSky.x, state.hemiSky.y, state.hemiSky.z);
          hemisphere.groundColor.setRGB(state.hemiGround.x, state.hemiGround.y, state.hemiGround.z);
          // Indoors (an ambient volume round the camera), the sky's fill and reflection dim.
          ambient.at(camera.position.x, camera.position.y, camera.position.z, inside);
          hemisphere.intensity = inside.ambient;
          scene.environmentIntensity = environment * inside.environment;
          exposure.value = state.exposure;
          if (!ctx.paused) {
            sky.time.value += dt;
            sky.cloudOffset.value.x -= wind.x * tuning.clouds.driftMps * dt;
            sky.cloudOffset.value.y -= wind.y * tuning.clouds.driftMps * dt;
          }
          const fog = scene.fog;
          if (fog) fog.color.setRGB(state.fog.x, state.fog.y, state.fog.z);
        },
      }),
      // The sky view is redrawn every frame before the scene (clouds drift, time moves).
      scheduler.register({
        id: 'atmosphere.skyView',
        phase: 'render',
        order: -10,
        enabled: true,
        update: () => {
          if (drawView) view.render(renderer);
        },
      }),
      exposeDebugState('keyLight', () => {
        const key = keyLight.current;
        if (!key) return null;
        const { light } = key;
        return {
          intensity: light.intensity,
          color: [light.color.r, light.color.g, light.color.b],
          direction: light.position.clone().normalize().toArray(),
          mapSize: light.shadow.mapSize.width,
          ...key.debug(),
        };
      }),
      exposeDebugState('atmosphere', () => ({
        sunElevationDeg: state.sunElevationDeg,
        moonElevationDeg: state.moonElevationDeg,
        moonPhase: state.moonPhase,
        moonIllumination: state.moonIllumination,
        dayness: state.dayness,
        keyIsSun: state.keyIsSun,
        exposure: state.exposure,
        cloudCover: sky.cloudCover.value,
        environment: scene.environmentIntensity,
        fill: hemisphere.intensity,
      })),
      exposeDebug('ambient', {
        add: (volume: AmbientVolume) => ambient.add(volume),
        count: () => ambient.count,
      }),
      exposeDebug('sky', {
        cover: (v: number) => {
          sky.cloudCover.value = v;
        },
        visible: (on: boolean) => {
          mesh.visible = on;
        },
        environment: (v: number) => {
          environment = v;
        },
        /** Stops redrawing the sky view (it keeps its last picture): for timing it. */
        redraw: (on: boolean) => {
          drawView = on;
        },
      }),
      registerDebugFolder('Sky', {
        environment: {
          kind: 'number',
          min: 0,
          max: 2,
          step: 0.05,
          get: () => environment,
          set: (v) => {
            environment = v;
          },
        },
        cloudCover: {
          kind: 'number',
          min: 0,
          max: 1,
          step: 0.05,
          get: () => sky.cloudCover.value,
          set: (v) => {
            sky.cloudCover.value = v;
          },
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      scene.remove(mesh);
      scene.remove(hemisphere);
      hemisphere.dispose();
      scene.environmentNode = previousEnvironment;
      exposure.value = 1;
      mesh.geometry.dispose();
      (mesh.material as { dispose(): void }).dispose();
      view.dispose();
    };
  }, [scheduler, scene, camera, renderer, atmosphere, time, uniforms, ambient, exposure]);
  return null;
}
