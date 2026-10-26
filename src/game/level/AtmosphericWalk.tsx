import { ATMOSPHERIC_WALK } from '@content/levels/slice';
import { useScheduler } from '@engine/core/scheduler-react';
import type { Lightning } from '@game/atmosphere/lightning';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { OpenWorld } from '@game/world/world-level';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { registerAtmosphericWalk } from './atmospheric-walk';

type AtmosphericWalkProps = {
  readonly world: OpenWorld;
  readonly time: GameTime;
  readonly weather: Weather;
  readonly lightning: Lightning;
  readonly events: GameEventBus;
};

/** Runs the Atmospheric Walk over the open world (P8.6, `?level=slice`). */
export function AtmosphericWalk({
  world,
  time,
  weather,
  lightning,
  events,
}: AtmosphericWalkProps): null {
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  // Pinned at mount (ARCHITECTURE §18 default-camera rule).
  const [camera] = useState(useThree((s) => s.camera));
  useEffect(() => {
    const index = world.layout.roads.findIndex((r) => r.id === ATMOSPHERIC_WALK.road);
    const road = world.terrain.roads[index]?.line;
    if (!road) throw new Error(`[slice] the world has no ${ATMOSPHERIC_WALK.road}`);
    return registerAtmosphericWalk(scheduler, {
      time,
      weather,
      lightning,
      events,
      road,
      heightAt: (x, z) => world.terrain.height(x, z),
      eye: camera.position,
      parent: scene,
    });
  }, [scheduler, world, time, weather, lightning, events, camera, scene]);
  return null;
}
