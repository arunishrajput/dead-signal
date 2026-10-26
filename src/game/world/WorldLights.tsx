import { LIGHTS_TUNING } from '@content/tuning/lights';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { LightManager, LightPoolSettings, LocalLightDef } from '@engine/render/light-manager';
import type { QualitySettings, QualityStore } from '@engine/render/quality';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';

type WorldLightsProps = {
  /** The lamps' registry (created by the level; streetlights and buildings add their lamps). */
  readonly manager: LightManager;
  readonly quality: QualityStore;
};

/** The pool for a tier: its lamp count, and its local shadows less the torch's. */
export function lightPool(settings: QualitySettings): LightPoolSettings {
  return {
    slots: settings.localLights,
    shadowSlots: Math.min(
      settings.localLights,
      Math.max(0, settings.shadows.localShadowLights - 1),
    ),
    maxDistanceM: LIGHTS_TUNING.maxDistanceM,
    fadeM: LIGHTS_TUNING.fadeM,
    slotFadeS: LIGHTS_TUNING.slotFadeS,
    shadowMapSize: LIGHTS_TUNING.shadowMapSize,
    // Lamps stand along roads, trees off them: only Ultra has the draw calls to spare.
    vegetationShadows: settings.tier === 'ultra',
  };
}

/**
 * The open world's local lights (P6.6): puts the light manager's pool in the scene for this tier
 * (a new pool on a tier change) and runs it in `lateUpdate` from the player's eye. Lamp flicker
 * follows the simulation clock, so it holds still while paused. Debug: `__DS__.state().lights`,
 * `__DS__.lights.add(def)`.
 */
export function WorldLights({ manager, quality }: WorldLightsProps): null {
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18 default-camera rule).
  const [camera] = useState(useThree((s) => s.camera));
  useEffect(() => {
    manager.setPool(lightPool(quality.getState().settings));
    scene.add(manager.group);
    const removers = [
      quality.subscribe((state, previous) => {
        if (state.settings !== previous.settings) manager.setPool(lightPool(state.settings));
      }),
      scheduler.register({
        id: 'world.lights',
        phase: 'lateUpdate',
        order: 40,
        enabled: true,
        update: (ctx, dt) => {
          const p = camera.position;
          manager.update(p.x, p.y, p.z, ctx.elapsedS, ctx.paused ? 0 : dt);
        },
      }),
      exposeDebugState('lights', () => manager.stats()),
      // Test lamps: `__DS__.lights.add(def)` returns its handle (remove(), setOn(), die()).
      exposeDebug('lights', { add: (def: LocalLightDef) => manager.add(def) }),
    ];
    return () => {
      for (const remove of removers) remove();
      scene.remove(manager.group);
      manager.setPool(null);
    };
  }, [manager, quality, scene, camera, scheduler]);
  return null;
}
