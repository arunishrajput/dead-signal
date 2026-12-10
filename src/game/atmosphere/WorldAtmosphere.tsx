import { ATMOSPHERE_TUNING } from '@content/tuning/atmosphere';
import { FOG_TUNING } from '@content/tuning/fog';
import { LIGHTNING_TUNING } from '@content/tuning/lightning';
import { OTHER_TUNING } from '@content/tuning/other';
import { CALENDAR } from '@content/world/calendar';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import { celestialPole, siderealAngle } from '@engine/render/celestial';
import type { QualityStore } from '@engine/render/quality';
import { sceneFogNode } from '@engine/render/tsl/fog';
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
import { Color, HemisphereLight, Matrix4, Vector3 } from 'three/webgpu';
import { useStore } from 'zustand';
import type { AmbientVolume, AmbientVolumes } from './ambient-volumes';
import type { AtmosphereState } from './atmosphere';
import { createAtmosphere } from './atmosphere';
import type { KeyLight } from './key-light';
import { createKeyLight } from './key-light';
import type { Lightning } from './lightning';
import type { OtherWorld } from './other-world';
import { blendOther } from './other-world';
import type { GameTime } from './time';
import type { Weather } from './weather';

type WorldAtmosphereProps = {
  readonly time: GameTime;
  /** Cloud cover, and how much of the sun or moon gets through it. */
  readonly weather: Weather;
  /** Its flashes light the scene, the sky and the fog (P7.6). */
  readonly lightning: Lightning;
  /** The open world's shared uniforms (the clouds drift with the wind). */
  readonly uniforms: WorldUniforms;
  /** Cascades, shadow map size and reach of the key light. */
  readonly quality: QualityStore;
  /** Interiors that dim the fill and the environment while the camera is inside (P10). */
  readonly ambient: AmbientVolumes;
  /** The post pipeline's exposure multiplier: fixed per time band, never from the picture. */
  readonly exposure: { value: number };
  /** The Other Kalaghat's blend (P15.5; absent: never). */
  readonly other?: OtherWorld;
  /** Has the scene been drawn yet (the loading screen's warm-up; absent: yes)? P18.8. */
  readonly warm?: boolean;
};

const _pole = new Vector3();
const _rotation = new Matrix4();
const _key = new Vector3();
const _flash = new Vector3();
const _c = new Color();
const luminance = (v: Vector3): number => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;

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
 * recomputed every frame from the clock; the weather (P7.1) sets the cloud cover and dims the key
 * light under it. The fog (P7.2, `scene.fogNode`, the sky too): the weather's haze and ground
 * layer, drifting downwind, in the time of day's fog colour dimmed under thick cloud.
 * Lightning (P7.6) flashes from the cloud over the strike: the key light (with its shadows) while
 * it outshines the moon, the fill, the clouds (so the environment and wet reflections flash too)
 * and the fog (the rain takes its tint from the fog).
 * Its system runs in `lateUpdate`, so scrubbing the time while paused still updates the view.
 * Debug: `__DS__.state().atmosphere`, `__DS__.sky.{environment(v), visible(on), redraw(on)}`,
 * `__DS__.ambient.{add(volume), count()}`, the Sky panel folder.
 */
export function WorldAtmosphere(props: WorldAtmosphereProps): null {
  const { time, weather, lightning, uniforms, quality, ambient, exposure, other } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18 default-camera rule): the cascades follow the player's eye.
  const [camera] = useState(useThree((s) => s.camera));
  const renderer = useRenderer();
  const [atmosphere] = useState(createAtmosphere);
  const shadows = useStore(quality, (s) => s.settings.shadows);
  // The key light is replaced on a tier change; the per-frame system reads the current one.
  const keyLight = useRef<KeyLight | null>(null);
  // Read each frame by the key light (a ref: the light isn't rebuilt when the game warms).
  const warm = useRef(props.warm ?? true);
  warm.current = props.warm ?? true;
  useEffect(() => {
    const key = createKeyLight(scene, camera, shadows, ATMOSPHERE_TUNING.keyShadowMinIntensity, {
      drawn: () => warm.current,
      frames: ATMOSPHERE_TUNING.keyShadowWarmFrames,
      holdS: ATMOSPHERE_TUNING.keyShadowHoldS,
    });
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
    sky.cloudCover.value = weather.values.cloudCover;
    const options = {
      moonRadiusDeg: tuning.moon.radiusDeg,
      starDensity: tuning.stars.density,
      starGrid: tuning.stars.grid,
      cloudScaleM: tuning.clouds.scaleM,
    };
    const view = createSkyView(sky, options, tuning.skyView);
    const fog = uniforms.fog;
    const mesh = createSkyMesh(sky, options, view.texture, fog);
    const previousFogNode = scene.fogNode;
    const fogNode = sceneFogNode(fog);
    scene.fogNode = fogNode;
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
    const flashTuning = LIGHTNING_TUNING.light;
    _c.set(flashTuning.color);
    const flashColor = new Vector3(_c.r, _c.g, _c.b);
    const removers = [
      scheduler.register({
        id: 'atmosphere.update',
        phase: 'lateUpdate',
        enabled: true,
        update: (ctx, dt) => {
          const minutes = time.clock.minutes;
          atmosphere.update(minutes);
          const otherK = other?.value ?? 0;
          blendOther(state, otherK);
          applySky(state, sky, coeffs, minutes);
          sky.cloudCover.value = weather.values.cloudCover;
          // What gets through the clouds; a thick deck is dark underneath too, and hides the moon.
          sky.cloudLight.value.multiplyScalar(weather.values.light);
          sky.moonColor.value.multiplyScalar(weather.values.light);
          sky.moonHalo.value.multiplyScalar(weather.values.light);
          _key.copy(state.keyLight).multiplyScalar(weather.values.light);
          // Lightning: the burst comes from the strike's cloud while it outshines the moon.
          _flash.copy(flashColor).multiplyScalar(lightning.flash);
          const burst = luminance(_flash) * flashTuning.key;
          const keyDirection = burst > luminance(_key) ? lightning.direction : state.keyDirection;
          _key.addScaledVector(_flash, flashTuning.key);
          keyLight.current?.update(keyDirection, _key, dt);
          const fill = flashTuning.fill;
          const fillGround = flashTuning.fillGround;
          hemisphere.color.setRGB(
            state.hemiSky.x + _flash.x * fill,
            state.hemiSky.y + _flash.y * fill,
            state.hemiSky.z + _flash.z * fill,
          );
          hemisphere.groundColor.setRGB(
            state.hemiGround.x + _flash.x * fillGround,
            state.hemiGround.y + _flash.y * fillGround,
            state.hemiGround.z + _flash.z * fillGround,
          );
          sky.flash.value.copy(_flash).multiplyScalar(flashTuning.clouds);
          sky.flashDirection.value.copy(lightning.direction);
          // Indoors (an ambient volume round the camera), the sky's fill and reflection dim.
          ambient.at(camera.position.x, camera.position.y, camera.position.z, inside);
          hemisphere.intensity = inside.ambient;
          scene.environmentIntensity = environment * inside.environment;
          exposure.value = state.exposure;
          uniforms.night.value = 1 - state.dayness;
          if (!ctx.paused) {
            sky.time.value += dt;
            sky.cloudOffset.value.x -= wind.x * tuning.clouds.driftMps * dt;
            sky.cloudOffset.value.y -= wind.y * tuning.clouds.driftMps * dt;
          }
          // The fog: the weather's, its patches drifting downwind; less light in it under cloud.
          const w = weather.values;
          fog.haze.value = w.fogDensity + OTHER_TUNING.fog.hazeAdd * otherK;
          fog.layer.value = w.fogLayer + OTHER_TUNING.fog.layerAdd * otherK;
          fog.layerHeightM.value = w.fogLayerHeightM;
          const lit = FOG_TUNING.cloudDim + (1 - FOG_TUNING.cloudDim) * w.light;
          fog.color.value
            .copy(state.fog)
            .multiplyScalar(lit)
            .addScaledVector(_flash, flashTuning.fog);
          if (!ctx.paused) {
            const drift = FOG_TUNING.driftMps * w.wind * dt;
            fog.drift.value.x += wind.x * drift;
            fog.drift.value.y += wind.y * drift;
          }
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
        fog: {
          on: scene.fogNode !== null,
          haze: fog.haze.value,
          hazeExtra: fog.hazeExtra.value,
          layer: fog.layer.value,
          layerHeightM: fog.layerHeightM.value,
          color: fog.color.value.toArray(),
        },
      })),
      exposeDebug('fog', {
        /** Turns the fog off and on (every fogged material recompiles): for timing it. */
        enabled: (on: boolean) => {
          scene.fogNode = on ? fogNode : null;
        },
      }),
      exposeDebug('ambient', {
        add: (volume: AmbientVolume) => ambient.add(volume),
        count: () => ambient.count,
      }),
      exposeDebug('sky', {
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
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      scene.remove(mesh);
      scene.remove(hemisphere);
      hemisphere.dispose();
      scene.environmentNode = previousEnvironment;
      scene.fogNode = previousFogNode;
      exposure.value = 1;
      mesh.geometry.dispose();
      (mesh.material as { dispose(): void }).dispose();
      view.dispose();
    };
  }, [
    scheduler,
    scene,
    camera,
    renderer,
    atmosphere,
    time,
    weather,
    lightning,
    uniforms,
    ambient,
    exposure,
    other,
  ]);
  return null;
}
