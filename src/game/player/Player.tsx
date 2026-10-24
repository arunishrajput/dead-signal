import type { LevelDef } from '@content/schemas/level.schema';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { GameInput } from '@game/input/game-input';
import type { SettingsStore } from '@game/stores/settings.store';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import { createPlayerBody } from './body';
import { createCameraRigSystem } from './camera-rig.system';
import { createControllerSystem } from './controller.system';
import { createLiveTuning, playerDebugFolder } from './debug';
import { createIntentSystem } from './intent.system';
import { createPlayerSim, placePlayer, playerSnapshot, spawnPlayer } from './player-sim';

type PlayerProps = {
  readonly input: GameInput;
  readonly settings: SettingsStore;
  readonly level: LevelDef;
};

type TeleportTarget = string | readonly [number, number, number];
type TeleportView = { readonly yawDeg?: number; readonly pitchDeg?: number };

const DEG = Math.PI / 180;

/**
 * The player (ARCHITECTURE §13): owns the hot sim state, the Rapier body and the player systems
 * (intent → controller → camera rig), spawned at the level's spawn. Mount inside `<Physics>`.
 * Debug: `__DS__.teleport(marker | [x, y, z], { yawDeg, pitchDeg })`, `__DS__.state().player`,
 * and the Player panel folder.
 */
export function Player({ input, settings, level }: PlayerProps): null {
  const scheduler = useScheduler();
  const { world, rapier } = useRapier();
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const tuning = createLiveTuning();
    const sim = createPlayerSim();
    spawnPlayer(sim, level, tuning.body.skinM);
    const body = createPlayerBody(world, rapier, tuning, sim.feet);

    const teleport = (target: TeleportTarget, view: TeleportView = {}): void => {
      const position = typeof target === 'string' ? level.markers[target] : target;
      if (!position) throw new Error(`[player] unknown marker: ${String(target)}`);
      const yawDeg = view.yawDeg ?? sim.yawRad / DEG;
      placePlayer(sim, position, yawDeg, view.pitchDeg ?? 0, tuning.body.skinM);
      body.teleport(sim.feet);
    };

    const removers = [
      scheduler.register(createIntentSystem({ input, sim, settings, tuning })),
      scheduler.register(createControllerSystem({ sim, body, tuning, rapier })),
      scheduler.register(createCameraRigSystem({ sim, camera, tuning })),
      exposeDebug('teleport', teleport),
      exposeDebugState('player', () => playerSnapshot(sim)),
      registerDebugFolder('Player', playerDebugFolder(tuning)),
    ];
    return () => {
      for (const remove of removers) remove();
      body.dispose();
    };
  }, [scheduler, world, rapier, camera, input, settings, level]);

  return null;
}
