import type { LevelDef } from '@content/schemas/level.schema';
import { CAMERA_TUNING } from '@content/tuning/camera';
import { HIDING_TUNING } from '@content/tuning/hiding';
import { NOISE_TUNING } from '@content/tuning/noise';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState, isDebugHookEnabled } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import { registerDebugFolder } from '@engine/debug/panel';
import type { Volumetrics } from '@engine/render/post/volumetric';
import type { QualityStore } from '@engine/render/quality';
import type { GameEventBus } from '@game/events';
import type { GameInput } from '@game/input/game-input';
import type { PlayerStatsStore } from '@game/stores/player-stats.store';
import type { SettingsStore } from '@game/stores/settings.store';
import type { GroundGate } from '@game/world/ground-gate';
import type { SurfaceMap } from '@game/world/surface-map';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { PerspectiveCamera } from 'three/webgpu';
import { createPlayerBody } from './body';
import { createCameraRigSystem } from './camera-rig.system';
import { createControllerSystem } from './controller.system';
import { createLiveTuning, playerDebugFolder, playerOverlayLine } from './debug';
import { FlashlightRig } from './FlashlightRig';
import type { Flashlight } from './flashlight';
import type { Hands } from './hands';
import type { HiddenInput, HiddenView } from './hiding';
import { createIntentSystem } from './intent.system';
import { eyeHeightFor } from './movement';
import { NoiseRings } from './NoiseRings';
import { createNoiseSystem } from './noise.system';
import type { PlayerFx } from './player-fx';
import { createPlayerSim, placePlayer, playerSnapshot } from './player-sim';
import type { PlayerPose } from './pose';
import { createStatsSystem } from './stats.system';

type PlayerProps = {
  /** The torch shows in the fog (P7.3). */
  readonly volumetrics: Volumetrics;
  readonly input: GameInput;
  readonly settings: SettingsStore;
  readonly level: LevelDef;
  readonly surfaces: SurfaceMap;
  readonly events: GameEventBus;
  readonly quality: QualityStore;
  /** Where the player's stats are published for the HUD. */
  readonly stats: PlayerStatsStore;
  /**
   * Where the player's position is published for other systems (streaming); the player spawns
   * where it is at mount (the level's spawn, or a loaded save's).
   */
  readonly pose: PlayerPose;
  /** The torch (GameRoot owns it: it's saved, P12.3). */
  readonly flashlight: Flashlight;
  /** Whether there is ground under a point yet; the controller holds the player until there is. */
  readonly ground: GroundGate;
  /** `?debug`: noise rings. */
  readonly debug: boolean;
  /** What the hands are doing (P11.7: a raised radio takes Q/E). */
  readonly hands?: Hands;
  /** Hidden in a hide spot (P13.7): the player is held still until they leave it. */
  readonly hiding?: {
    readonly hidden: unknown;
    /** P14.7: the hidden view (the camera rig's eye) and the step taking peek and breath. */
    readonly view?: HiddenView;
    step?(dtS: number, input: HiddenInput): void;
  };
  /** Where the player's teleport is published for game code (hiding places the player), or null. */
  readonly placePort?: { current: PlaceFn | null };
  /** Fear's sway and panic (P14.1). */
  readonly fx?: PlayerFx;
};

/** Puts the player at (x, y, z) facing `yawDeg`. */
export type PlaceFn = (x: number, y: number, z: number, yawDeg: number) => void;

type TeleportTarget = string | readonly [number, number, number];
type TeleportView = { readonly yawDeg?: number; readonly pitchDeg?: number };

const DEG = Math.PI / 180;

/**
 * The player (ARCHITECTURE §13): owns the hot sim state, the Rapier body and the player systems
 * (intent → controller → camera rig, noise), spawned at the level's spawn. Mount inside
 * `<Physics>`. Debug: `__DS__.teleport(marker | [x, y, z], { yawDeg, pitchDeg })`,
 * `__DS__.state().player` and `.noise`, the Player panel folder, an overlay line and noise rings.
 */
export function Player(props: PlayerProps): ReactElement {
  const { input, settings, level, surfaces, events, quality, stats, pose, ground, debug } = props;
  const { volumetrics, hands, flashlight, hiding, placePort, fx } = props;
  const scheduler = useScheduler();
  const { world, rapier } = useRapier();
  // The player's own camera: the default when the player mounts. Another camera made the default
  // later (the asset viewer's orbit, cutscenes) must not respawn the player or move its rig.
  const [camera] = useState(useThree((s) => s.camera));
  const [tuning] = useState(createLiveTuning);
  const [sim] = useState(() => createPlayerSim(tuning));
  // A cell loaded into the torch from the jhola (P11.3) replaces the old one: a full charge.
  useEffect(
    () =>
      events.on('item:combined', (e) => {
        if (e.loads === 'torch') flashlight.charge = 1;
      }),
    [events, flashlight],
  );

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera))
      throw new Error('[player] needs a perspective camera');
    placePlayer(sim, [pose.x, pose.y, pose.z], pose.yawRad / DEG, 0, tuning.body.skinM);
    const body = createPlayerBody(world, rapier, tuning, sim.feet);

    const teleport = (target: TeleportTarget, view: TeleportView = {}): void => {
      const position = typeof target === 'string' ? level.markers[target] : target;
      if (!position) throw new Error(`[player] unknown marker: ${String(target)}`);
      const yawDeg = view.yawDeg ?? sim.yawRad / DEG;
      placePlayer(sim, position, yawDeg, view.pitchDeg ?? 0, tuning.body.skinM);
      body.teleport(sim.feet);
    };
    if (placePort) placePort.current = (x, y, z, yawDeg) => teleport([x, y, z], { yawDeg });

    const rig = createCameraRigSystem({
      sim,
      camera,
      tuning,
      cam: CAMERA_TUNING,
      settings,
      body,
      events,
      ...(fx ? { fx } : {}),
      ...(hiding?.view ? { hidden: hiding.view } : {}),
    });
    let wasHidden = false;
    const writePose = (): void => {
      pose.x = sim.feet.x;
      pose.y = sim.feet.y;
      pose.z = sim.feet.z;
      pose.yawRad = sim.yawRad;
      pose.pitchRad = sim.pitchRad;
      pose.eyeM = eyeHeightFor(sim.stance, tuning.body);
      pose.crouched = sim.stance === 'crouching';
    };
    writePose();
    const removers = [
      // lateUpdate runs while paused too: a teleport from a menu or the console moves the pose.
      scheduler.register({
        id: 'player.pose',
        phase: 'lateUpdate',
        enabled: true,
        update: writePose,
      }),
      scheduler.register(
        createIntentSystem({ input, sim, settings, tuning, hands, ...(fx ? { fx } : {}) }),
      ),
      // Hidden (P13.7): no walking, running, jumping or leaning out of a hide spot; looking only.
      scheduler.register({
        id: 'player.hidden',
        phase: 'preUpdate',
        order: 5,
        enabled: true,
        update: (_ctx, dt) => {
          if (fx?.deathActive) {
            // Dying (P14.8): no walking, running, jumping or leaning; the sequence has the view.
            sim.move.x = 0;
            sim.move.y = 0;
            sim.sprintRequested = false;
            sim.jump.bufferS = 0;
            sim.leanInput = 0;
            return;
          }
          if (!hiding?.hidden) {
            wasHidden = false;
            if (fx) fx.shade01 = 0;
            return;
          }
          sim.move.x = 0;
          sim.move.y = 0;
          sim.sprintRequested = false;
          sim.jump.bufferS = 0;
          sim.leanInput = 0;
          const view = hiding.view;
          if (!view) return;
          // P14.7: Q/E peek, Space holds the breath; the look stays within the hidden view.
          const peek = (input.held('leanRight') ? 1 : 0) - (input.held('leanLeft') ? 1 : 0);
          hiding.step?.(dt, { peek, holdBreath: input.held('jump') });
          if (!wasHidden) {
            wasHidden = true;
            sim.yawRad = view.yawRad;
            sim.pitchRad = 0;
          }
          const yawMax = HIDING_TUNING.lookDeg.yaw * DEG;
          const pitchMax = HIDING_TUNING.lookDeg.pitch * DEG;
          const rel = Math.atan2(
            Math.sin(sim.yawRad - view.yawRad),
            Math.cos(sim.yawRad - view.yawRad),
          );
          sim.yawRad = view.yawRad + Math.min(yawMax, Math.max(-yawMax, rel));
          sim.pitchRad = Math.min(pitchMax, Math.max(-pitchMax, sim.pitchRad));
          if (fx) fx.shade01 = view.shade;
        },
      }),
      scheduler.register(
        createControllerSystem({
          sim,
          body,
          tuning,
          rapier,
          surfaces,
          events,
          ground,
          ...(fx ? { fx } : {}),
        }),
      ),
      scheduler.register(rig),
      scheduler.register(createNoiseSystem({ sim, tuning, noise: NOISE_TUNING, events })),
      scheduler.register(createStatsSystem({ sim, flashlight, store: stats, tuning })),
      exposeDebug('teleport', teleport),
      // The bounds system's recovery (P4.8): back to the last safe spot.
      events.on('player:out-of-bounds', ({ recoverTo }) =>
        teleport([recoverTo.x, recoverTo.y, recoverTo.z]),
      ),
      exposeDebugState('player', () => playerSnapshot(sim)),
      exposeDebugState('camera', () => ({
        position: camera.position.toArray(),
        rollDeg: (camera.rotation.z * 180) / Math.PI,
        ...rig.state,
      })),
      registerDebugFolder('Player', playerDebugFolder(tuning)),
      registerOverlayLine('player', () => playerOverlayLine(sim)),
    ];
    if (isDebugHookEnabled()) {
      // For tests: how much noise and how many footsteps the player has made, and the last ones.
      let emitted = 0;
      let lastRadius = 0;
      removers.push(
        events.on('noise:emitted', (noise) => {
          if (noise.source !== 'player') return;
          emitted += 1;
          lastRadius = noise.radius;
        }),
        exposeDebugState('noise', () => ({ emitted, lastRadius })),
      );
      let steps = 0;
      let lastStep: { surface: string; foot: string } | null = null;
      removers.push(
        events.on('player:footstep', (step) => {
          steps += 1;
          lastStep = { surface: step.surface, foot: step.foot };
        }),
        exposeDebugState('footsteps', () => ({ count: steps, last: lastStep })),
      );
    }
    return () => {
      for (const remove of removers) remove();
      if (placePort) placePort.current = null;
      body.dispose();
    };
  }, [
    scheduler,
    world,
    rapier,
    camera,
    input,
    settings,
    level,
    surfaces,
    events,
    stats,
    pose,
    ground,
    sim,
    flashlight,
    tuning,
    hands,
    hiding,
    placePort,
    fx,
  ]);

  return (
    <>
      <FlashlightRig
        volumetrics={volumetrics}
        sim={sim}
        flashlight={flashlight}
        input={input}
        settings={settings}
        events={events}
        quality={quality}
        player={tuning}
      />
      {debug && <NoiseRings sim={sim} events={events} />}
    </>
  );
}
