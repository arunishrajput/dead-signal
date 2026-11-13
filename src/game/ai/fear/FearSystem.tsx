import { FEAR_TUNING } from '@content/tuning/fear';
import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import { WOUND_TUNING } from '@content/tuning/wound';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayGraph, registerOverlayLine } from '@engine/debug/overlay';
import { queryGroups } from '@engine/physics/groups';
import type { CreatureRuntime } from '@game/ai/creature-runtime';
import type { GameTime } from '@game/atmosphere/time';
import type { GameEventBus } from '@game/events';
import { useLevelEnv } from '@game/level/level-env';
import type { Flashlight } from '@game/player/flashlight';
import { dropFlashlight } from '@game/player/flashlight';
import type { PlayerFx } from '@game/player/player-fx';
import type { PlayerPose } from '@game/player/pose';
import type { Wards } from '@game/protections/wards';
import type { ScreenFx } from '@game/render/screen-fx';
import type { SettingsStore } from '@game/stores/settings.store';
import type { WorldDeltasStore } from '@game/stores/world-deltas.store';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import type { FearInputs, FearState } from './fear';
import { fear01, fearImpulse, hallucinationPerMin, stepFear, swayRad, yawToward } from './fear';

const OCCLUDERS = queryGroups(['WORLD_STATIC']);
const DEG = Math.PI / 180;
/** The player's chest above the feet, where lamp light and sight lines are measured, m. */
const CHEST_M = 1.2;
/** The Deep Sthaan's POIs (P12.4, `content/world/layout.ts`). */
const SHRINE_PREFIX = 'poi:sthaan-';

export type FearProps = {
  readonly fear: FearState;
  readonly fx: PlayerFx;
  readonly screenFx: ScreenFx | null;
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  readonly torch: Flashlight;
  readonly time: GameTime;
  readonly settings: SettingsStore;
  readonly wards: Wards;
  /** Which shrines are lit (P12.4's world deltas). */
  readonly deltas: WorldDeltasStore;
  readonly creatures: { readonly current: CreatureRuntime | null };
  /** Uniform [0, 1) (the torch drop's roll). */
  readonly rand: () => number;
};

/** What the fear system saw at its last tick (`__DS__.state().fear`). */
type FearView = {
  dark: boolean;
  lampLight: number;
  safe: boolean;
  ears: boolean;
  creatureM: number;
  seen: boolean;
  chased: boolean;
  panics: number;
  torchDrops: number;
};

/**
 * Fear, *Dhadkan* (P14.1, GDD §7.8), mounted inside the level (`LevelEnv`'s lamps, Rapier's
 * rays): `ai.fear` (update, `tickHz`) reads the surroundings (the torch, lamp light at the chest,
 * night; lit shrines and diyas' circles; the nearest creature, whether the player sees one, a
 * chase; covered ears), spikes on events (scares, a chase starting, the catch, the lure's cry, a
 * slammed door, lightning), steps the heart (`fear.ts`) and drives its outputs: the screen
 * (`ScreenFx.setFear`; the heartbeat audio follows the screen), the camera's sway, panic's coarse
 * look and jerk toward the last sound, and a dropped torch beam. The Director reads the heart and
 * `hallucinationPerMin` (P14.2). Debug: `__DS__.fear.{state(), impulse(bpm), pin(bpm | null),
 * panic({ toward?, dropTorch? })}`, `state().fear`, an overlay line and the `fear` graph (`?debug`).
 */
export function FearSystem(props: FearProps): null {
  const { fear, fx, screenFx, events, pose, torch, time, settings, wards, deltas } = props;
  const { creatures, rand } = props;
  const scheduler = useScheduler();
  const env = useLevelEnv();
  const { world, rapier } = useRapier();

  useEffect(() => {
    const t = FEAR_TUNING;
    const shrines = (env.world?.layout.pois ?? [])
      .filter((p) => p.id.startsWith(SHRINE_PREFIX))
      .map((p) => ({ id: p.id, x: p.position[0], z: p.position[1] }));
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const blocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const length = Math.hypot(dx, dy, dz);
      if (length < 0.05) return false;
      ray.origin.x = ax;
      ray.origin.y = ay;
      ray.origin.z = az;
      ray.dir.x = dx / length;
      ray.dir.y = dy / length;
      ray.dir.z = dz / length;
      return world.castRay(ray, length - 0.05, true, undefined, OCCLUDERS) !== null;
    };
    const view: FearView = {
      dark: false,
      lampLight: 0,
      safe: false,
      ears: false,
      creatureM: Number.POSITIVE_INFINITY,
      seen: false,
      chased: false,
      panics: 0,
      torchDrops: 0,
    };
    const inputs: {
      -readonly [K in keyof FearInputs]: FearInputs[K];
    } = {
      dark: false,
      lampLit: false,
      safe: false,
      earsCovered: false,
      creatureM: Number.POSITIVE_INFINITY,
      creatureSeen: false,
      chased: false,
    };
    let ears = false;
    let pinned: number | null = null;
    let nowS = 0;
    // The last sound worth turning to (not the player's own): panic's jerk looks there.
    const sound = { x: 0, z: 0, atS: Number.NEGATIVE_INFINITY };
    const heard = (x: number, z: number): void => {
      sound.x = x;
      sound.z = z;
      sound.atS = nowS;
    };
    const near = (x: number, z: number, m: number): boolean =>
      Math.hypot(x - pose.x, z - pose.z) <= m;

    const isSafe = (): boolean => {
      const lit = deltas.getState().lit;
      for (const s of shrines) {
        if (lit.includes(s.id) && near(s.x, s.z, t.shrineRadiusM)) return true;
      }
      for (const w of wards.list()) {
        if (w.source !== 'diya' || w.shape.kind !== 'circle') continue;
        if (near(w.shape.x, w.shape.z, w.shape.radiusM)) return true;
      }
      return false;
    };

    /** Does the player see this creature now (view cone, range by light, a clear line)? */
    const sees = (x: number, y: number, z: number, d: number, torchLit: boolean): boolean => {
      const dx = x - pose.x;
      const dz = z - pose.z;
      const off = Math.abs(yawToward(pose.x, pose.z, pose.yawRad, x, z));
      if (off > t.sight.halfAngleDeg * DEG) return false;
      const lampLit = env.lights.lightAt(x, y + CHEST_M, z) >= t.darkLightBelow;
      const range = torchLit || lampLit ? t.sight.litM : t.sight.darkM;
      if (d > range || Math.hypot(dx, dz) < 0.01) return false;
      return !blocked(pose.x, pose.y + pose.eyeM, pose.z, x, y + CHEST_M, z);
    };

    /** Panic begins (`stepFear` said so, or debug: `toward` a sound, `dropTorch` forced). */
    const panic = (
      options: { readonly toward?: { x: number; z: number }; readonly dropTorch?: boolean } = {},
    ): void => {
      fear.panicS = t.panic.durationS;
      fear.panicCooldownS = t.panic.cooldownS;
      view.panics++;
      if (options.toward) heard(options.toward.x, options.toward.z);
      const reduce = settings.getState().accessibility.reduceMotion;
      const recent = nowS - sound.atS <= t.panic.soundMaxAgeS;
      if (!reduce && recent && near(sound.x, sound.z, t.panic.soundMaxM)) {
        fx.jerkYawRad =
          yawToward(pose.x, pose.z, pose.yawRad, sound.x, sound.z) * t.panic.jerkShare;
        fx.jerkS = t.panic.jerkS;
      }
      const roll = options.dropTorch ?? rand() < t.panic.torchDropChance;
      const dropped = roll && dropFlashlight(torch, FLASHLIGHT_TUNING);
      if (dropped) view.torchDrops++;
      events.emit('fear:panicked', { bpm: fear.bpm, torchDropped: dropped });
    };

    const removers = [
      scheduler.register({
        id: 'ai.fear',
        phase: 'update',
        order: 50,
        tickHz: t.tickHz,
        enabled: true,
        update: (_ctx, dt) => {
          nowS += dt;
          const chestY = pose.y + CHEST_M;
          const torchLit = torch.on && torch.level > 0.3;
          const lampLight = env.lights.lightAt(pose.x, chestY, pose.z);
          inputs.lampLit = lampLight >= t.darkLightBelow;
          inputs.dark = time.isNight && !torchLit && !inputs.lampLit;
          inputs.safe = isSafe();
          inputs.earsCovered = ears;
          // The nearest creature, whether one is chasing, and (one ray) whether the nearest is seen.
          let nearest = Number.POSITIVE_INFINITY;
          let nx = 0;
          let ny = 0;
          let nz = 0;
          let chased = false;
          for (const sim of creatures.current?.list() ?? []) {
            if (sim.lod !== 'near') continue;
            const m = sim.mover;
            const d = Math.hypot(m.x - pose.x, m.y - pose.y, m.z - pose.z);
            if (sim.state === 'chase') chased = true;
            if (d < nearest) {
              nearest = d;
              nx = m.x;
              ny = m.y;
              nz = m.z;
            }
          }
          inputs.creatureM = nearest;
          inputs.chased = chased;
          inputs.creatureSeen = Number.isFinite(nearest) && sees(nx, ny, nz, nearest, torchLit);

          if (pinned !== null) {
            fear.bpm = pinned;
            fear.target = pinned;
            fear.spike = 0;
            fear.panicS = Math.max(0, fear.panicS - dt);
            fear.panicCooldownS = Math.max(0, fear.panicCooldownS - dt);
          } else if (stepFear(fear, inputs, dt, t).panicked) {
            panic();
          }

          // A wound shows as the fear look's closing edges (P14.2b, GDD §7.7 "blurred edges").
          screenFx?.setFear(Math.max(fear01(fear.bpm, t), fx.wound01 * WOUND_TUNING.screen));
          screenFx?.setShade(Math.max(fx.shade01, fx.deathShade01));
          fx.swayRad = swayRad(fear.bpm, t);
          fx.panicS = fear.panicS;
          fx.lookScale = t.panic.lookScale;

          fear.dark = inputs.dark;
          fear.safe = inputs.safe;
          view.dark = inputs.dark;
          view.lampLight = lampLight;
          view.safe = inputs.safe;
          view.ears = ears;
          view.creatureM = nearest;
          view.seen = inputs.creatureSeen;
          view.chased = chased;
        },
      }),
      events.on('player:ears-covered', (e) => {
        ears = e.covered;
      }),
      events.on('scare:triggered', (e) => fearImpulse(fear, e.fear ?? t.impulse.scare, t)),
      events.on('creature:state-changed', (e) => {
        if (e.to === 'chase' && e.from !== 'chase') fearImpulse(fear, t.impulse.chaseBegan, t);
      }),
      events.on('creature:caught', (e) => {
        fearImpulse(fear, t.impulse.caught, t);
        heard(e.pos.x, e.pos.z);
      }),
      events.on('creature:lured', (e) => {
        fearImpulse(fear, t.impulse.cry, t);
        heard(e.pos.x, e.pos.z);
      }),
      events.on('door:slammed', (e) => {
        if (!near(e.pos.x, e.pos.z, t.impulse.doorSlamM)) return;
        fearImpulse(fear, t.impulse.doorSlam, t);
        heard(e.pos.x, e.pos.z);
      }),
      events.on('noise:emitted', (e) => {
        if (e.source !== 'player') heard(e.pos.x, e.pos.z);
      }),
      // A Listener's grab: fear to the max at once (GDD §7.7).
      events.on('listener:grabbed', () => {
        fear.spike = t.spikeMax;
        fear.bpm = t.bpm.max;
      }),
      events.on('lightning:struck', (e) => {
        if (e.distanceM <= t.impulse.lightningM) {
          fearImpulse(fear, t.impulse.lightning * Math.min(1, e.intensity), t);
        }
      }),
      exposeDebug('fear', {
        state: () => ({ ...fear }),
        impulse: (bpm: number) => fearImpulse(fear, bpm, t),
        pin: (bpm: number | null) => {
          pinned = bpm === null ? null : Math.min(t.bpm.max, Math.max(t.bpm.rest, bpm));
        },
        panic: (options?: { toward?: { x: number; z: number }; dropTorch?: boolean }) =>
          panic(options),
      }),
      exposeDebugState('fear', () => ({
        bpm: Math.round(fear.bpm * 10) / 10,
        target: Math.round(fear.target * 10) / 10,
        spike: Math.round(fear.spike * 10) / 10,
        aloneS: Math.round(fear.aloneS),
        panicS: fear.panicS,
        hallucinationPerMin: hallucinationPerMin(fear.bpm, t),
        pinned,
        ...view,
        creatureM: Number.isFinite(view.creatureM) ? Math.round(view.creatureM * 10) / 10 : null,
      })),
      registerOverlayLine(
        'fear',
        () =>
          `fear ${fear.bpm.toFixed(0)} bpm → ${fear.target.toFixed(0)} +${fear.spike.toFixed(0)}` +
          `${view.dark ? '  dark' : ''}${view.safe ? '  safe' : ''}${view.ears ? '  ears' : ''}` +
          `${view.seen ? '  SEEN' : ''}${view.chased ? '  CHASED' : ''}` +
          `${fear.panicS > 0 ? '  PANIC' : ''}  alone ${fear.aloneS.toFixed(0)} s`,
      ),
      registerOverlayGraph('fear', {
        label: 'fear',
        min: t.bpm.rest,
        max: t.bpm.max,
        guides: [100, t.sway.fromBpm, t.panic.atBpm],
        series: [
          { name: 'bpm', color: '#ff6b5a', get: () => fear.bpm },
          { name: 'target', color: '#8fb3ff', get: () => fear.target },
        ],
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      fx.swayRad = 0;
      fx.panicS = 0;
      fx.jerkYawRad = 0;
    };
  }, [
    scheduler,
    env,
    world,
    rapier,
    fear,
    fx,
    screenFx,
    events,
    pose,
    torch,
    time,
    settings,
    wards,
    deltas,
    creatures,
    rand,
  ]);
  return null;
}
