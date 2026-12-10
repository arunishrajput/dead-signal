import type { FlashlightTuning } from '@content/tuning/flashlight';
import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import type { PlayerTuning } from '@content/tuning/player';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import type { DebugControl } from '@engine/debug/panel';
import { registerDebugFolder } from '@engine/debug/panel';
import { queryGroups } from '@engine/physics/groups';
import type { Volumetrics } from '@engine/render/post/volumetric';
import type { QualityStore } from '@engine/render/quality';
import type { GameEventBus } from '@game/events';
import type { GameInput } from '@game/input/game-input';
import { TORCH_VOLUME } from '@game/render/post';
import type { SettingsStore } from '@game/stores/settings.store';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { PerspectiveCamera, SpotLight } from 'three/webgpu';
import { useStore } from 'zustand';
import type { Flashlight } from './flashlight';
import { createFlashlightSystem } from './flashlight.system';
import { flashlightCookie, setLightCookie } from './flashlight-cookie';
import type { PlayerSim } from './player-sim';

type FlashlightRigProps = {
  /** The torch's beam in the fog (P7.3). */
  readonly volumetrics: Volumetrics;
  readonly sim: PlayerSim;
  /** The torch's state (owned by Player, which also publishes it to the HUD). */
  readonly flashlight: Flashlight;
  readonly input: GameInput;
  readonly settings: SettingsStore;
  readonly events: GameEventBus;
  readonly quality: QualityStore;
  readonly player: PlayerTuning;
};

// Spot shadow setup (rendering detail): a 1K map is plenty for a 28° cone.
const SHADOW_MAP_SIZE = 1024;
const SHADOW_NEAR_M = 0.1;
const SHADOW_BIAS = -0.0002;
const SHADOW_NORMAL_BIAS = 0.02;
/** What the torch meters (P18.7): the world and doors, not creatures or pickups. */
const METERED = queryGroups(['WORLD_STATIC', 'WORLD_DYNAMIC']);

// The panel edits numbers in nested groups; tuples (the hand offset) stay as they are.
type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object
      ? Mutable<T[K]>
      : T[K];
};

const number = (
  get: () => number,
  set: (v: number) => void,
  min: number,
  max: number,
  step: number,
): DebugControl => ({ kind: 'number', min, max, step, get, set });

/**
 * The player's torch (GDD §7.2): a SpotLight with a procedural cookie, driven by the flashlight
 * system. It casts shadows on tiers with a local-shadow budget (PRD §6.1: Medium and up). Debug:
 * `__DS__.flashlight.setCharge(0..1)`, `state().flashlight`, the Flashlight panel folder.
 */
export function FlashlightRig(props: FlashlightRigProps): ReactElement {
  const { sim, flashlight, input, settings, events, quality, player } = props;
  const scheduler = useScheduler();
  const { world, rapier } = useRapier();
  // Pinned to the player's camera, like Player: the torch stays with the player's eye.
  const [camera] = useState(useThree((s) => s.camera));
  const [tuning] = useState<Mutable<FlashlightTuning>>(() => structuredClone(FLASHLIGHT_TUNING));
  const castShadow = useStore(quality, (s) => s.settings.shadows.localShadowLights > 0);
  // A new light whenever the tier turns its shadow on or off, never `castShadow` toggled on one:
  // three keys render objects by light id + castShadow, so toggling back would reuse ones built
  // with the shadow node it disposed in between (a crash on meshes hidden meanwhile, e.g. pooled
  // grass patches or far chunks). A new id rebuilds them all.
  const light = useMemo(() => {
    const spot = new SpotLight(FLASHLIGHT_TUNING.color, 0);
    spot.decay = 2;
    spot.castShadow = castShadow;
    spot.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    spot.shadow.camera.near = SHADOW_NEAR_M;
    spot.shadow.bias = SHADOW_BIAS;
    spot.shadow.normalBias = SHADOW_NORMAL_BIAS;
    // The torch's shadows include vegetation (engine/render/layers.ts).
    spot.shadow.camera.layers.enableAll();
    setLightCookie(
      spot,
      flashlightCookie(FLASHLIGHT_TUNING.spillScale, FLASHLIGHT_TUNING.spillLevel),
    );
    return spot;
  }, [castShadow]);
  useEffect(() => () => light.dispose(), [light]);
  const { volumetrics } = props;
  useEffect(() => volumetrics.register(light, TORCH_VOLUME), [volumetrics, light]);

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera))
      throw new Error('[flashlight] needs a perspective camera');
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const system = createFlashlightSystem({
      sim,
      flashlight,
      light,
      camera,
      input,
      settings,
      events,
      tuning,
      player,
      probe: (ox, oy, oz, dx, dy, dz, maxM) => {
        ray.origin.x = ox;
        ray.origin.y = oy;
        ray.origin.z = oz;
        ray.dir.x = dx;
        ray.dir.y = dy;
        ray.dir.z = dz;
        return world.castRay(ray, maxM, true, undefined, METERED)?.timeOfImpact ?? null;
      },
    });
    const removers = [
      scheduler.register(system),
      exposeDebug('flashlight', {
        setCharge: (charge: number) => {
          flashlight.charge = Math.min(1, Math.max(0, charge));
        },
      }),
      exposeDebugState('flashlight', () => ({
        on: flashlight.on,
        charge: Math.round(flashlight.charge * 1000) / 1000,
        focused: flashlight.focused,
        boostS: Math.round(flashlight.boostS * 100) / 100,
        cooldownS: Math.round(flashlight.cooldownS * 100) / 100,
        level: flashlight.level,
        intensityCd: light.intensity,
        meteredLux: Math.round(system.view.lux * 10) / 10,
        adapt: Math.round(system.view.adapt * 1000) / 1000,
        coneDeg: (light.angle * 360) / Math.PI / tuning.spillScale,
      })),
      registerOverlayLine(
        'flashlight',
        () =>
          `torch  ${flashlight.on ? 'on' : 'off'}  │  cell ${(flashlight.charge * 100).toFixed(0)}%` +
          `${flashlight.focused ? '  │  focus' : ''}${flashlight.boostS > 0 ? '  │  shaken' : ''}` +
          `  │  beam ${(flashlight.level * 100).toFixed(0)}%` +
          `  │  meter ${system.view.lux.toFixed(1)} lx → ×${system.view.adapt.toFixed(2)}`,
      ),
      registerDebugFolder('Flashlight', {
        on: {
          kind: 'toggle',
          get: () => flashlight.on,
          set: (on) => {
            flashlight.on = on;
          },
        },
        charge: number(
          () => flashlight.charge,
          (v) => {
            flashlight.charge = v;
          },
          0,
          1,
          0.01,
        ),
        intensityCd: number(
          () => tuning.intensityCd,
          (v) => {
            tuning.intensityCd = v;
          },
          0,
          1500,
          10,
        ),
        coneDeg: number(
          () => tuning.coneDeg,
          (v) => {
            tuning.coneDeg = v;
          },
          8,
          70,
          1,
        ),
        penumbra: number(
          () => tuning.penumbra,
          (v) => {
            tuning.penumbra = v;
          },
          0,
          1,
          0.05,
        ),
        adaptAboveLux: number(
          () => tuning.adapt.aboveLux,
          (v) => {
            tuning.adapt.aboveLux = v;
          },
          1,
          200,
          1,
        ),
        adaptStrength: number(
          () => tuning.adapt.strength,
          (v) => {
            tuning.adapt.strength = v;
          },
          0,
          1,
          0.05,
        ),
        lagRadPerS: number(
          () => tuning.rig.lagRadPerS,
          (v) => {
            tuning.rig.lagRadPerS = v;
          },
          4,
          40,
          1,
        ),
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [
    scheduler,
    camera,
    sim,
    flashlight,
    light,
    input,
    settings,
    events,
    tuning,
    player,
    world,
    rapier,
  ]);

  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
}
