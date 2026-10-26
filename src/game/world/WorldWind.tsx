import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { Weather } from '@game/atmosphere/weather';
import type { PlayerPose } from '@game/player/pose';
import { useEffect } from 'react';
import type { WorldUniforms } from './world-uniforms';

type WorldWindProps = {
  readonly uniforms: WorldUniforms;
  /** Sets the base strength (calm in a fog bank, a gale in the storm). */
  readonly weather: Weather;
  /** Where `__DS__.state().wind` reports the local strength. */
  readonly pose: PlayerPose;
};

/**
 * Ticks the open world's wind (`world.wind`, update phase: it stops while the game is paused) at
 * the weather's strength. Debug: `__DS__.state().wind`, `__DS__.wind.{set, at}` (the strength
 * follows the weather; `set` changes the gusts and direction), the Wind panel folder.
 */
export function WorldWind({ uniforms, weather, pose }: WorldWindProps): null {
  const scheduler = useScheduler();
  useEffect(() => {
    const { wind } = uniforms;
    const removers = [
      scheduler.register({
        id: 'world.wind',
        phase: 'update',
        enabled: true,
        update: (_ctx, dt) => {
          wind.setStrength(weather.values.wind);
          wind.update(dt);
        },
      }),
      exposeDebugState('wind', () => {
        const d = wind.uniforms.direction.value;
        return {
          directionDeg: (Math.atan2(d.x, d.y) * 180) / Math.PI,
          strength: wind.settings.strength,
          gust: wind.settings.gust,
          timeS: wind.timeS,
          atPlayer: wind.at(pose.x, pose.z),
        };
      }),
      exposeDebug('wind', {
        set: (patch: Parameters<typeof wind.set>[0]) => wind.set(patch),
        at: (x: number, z: number) => wind.at(x, z),
      }),
      registerDebugFolder('Wind', {
        gust: {
          kind: 'number',
          min: 0,
          max: 3,
          step: 0.05,
          get: () => wind.settings.gust.amount,
          set: (amount) => wind.set({ gust: { amount } }),
        },
        directionDeg: {
          kind: 'number',
          min: 0,
          max: 360,
          step: 5,
          get: () => wind.settings.directionDeg,
          set: (directionDeg) => wind.set({ directionDeg }),
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [uniforms, weather, pose, scheduler]);
  return null;
}
