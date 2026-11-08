import type { ActionId } from '@content/input/bindings';
import { MAP_TUNING } from '@content/tuning/map';
import type { Clock } from '@engine/core/clock';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { PlayerPose } from '@game/player/pose';
import type { MapStore, WatchStore } from '@game/stores/map.store';
import type { MapPlace } from './discovery';
import { discover } from './discovery';

const DEG = 180 / Math.PI;

/**
 * The map's and the watch's feeds (P11.8): `world.map` (update, `publishHz`) discovers places
 * around the player and publishes the map (the player placed only near a known place);
 * `ui.watch` (input phase: it works while the world waits) raises and lowers the watch on the
 * `watch` action and keeps its minute. Returns the remover. Debug: `__DS__.map.{discoverAll()}`,
 * `__DS__.state().map`, `.watch`.
 */
export function registerMapAndWatch(
  scheduler: Scheduler,
  deps: {
    readonly places: readonly MapPlace[];
    readonly pose: PlayerPose;
    readonly clock: Clock;
    readonly input: { pressed(action: ActionId): boolean };
    readonly map: MapStore;
    readonly watch: WatchStore;
    readonly playing: () => boolean;
  },
): () => void {
  const { places, pose, clock, input, map, watch, playing } = deps;
  const removers = [
    scheduler.register({
      id: 'world.map',
      phase: 'update',
      tickHz: MAP_TUNING.publishHz,
      enabled: true,
      update: () => {
        const prev = map.getState();
        const { found, here } = discover(places, pose.x, pose.z, prev.discovered, MAP_TUNING);
        const player = here
          ? {
              x: Math.round(pose.x),
              z: Math.round(pose.z),
              yawDeg: Math.round((pose.yawRad * DEG) / 5) * 5,
            }
          : null;
        const samePlayer =
          player === prev.player ||
          (player !== null &&
            prev.player !== null &&
            player.x === prev.player.x &&
            player.z === prev.player.z &&
            player.yawDeg === prev.player.yawDeg);
        if (found.length === 0 && here === prev.here && samePlayer) return;
        map.setState({
          discovered: found.length > 0 ? [...prev.discovered, ...found] : prev.discovered,
          here,
          player,
        });
      },
    }),
    scheduler.register({
      id: 'ui.watch',
      phase: 'input',
      order: 11,
      enabled: true,
      update: () => {
        const prev = watch.getState();
        const raised = playing() && input.pressed('watch') ? !prev.raised : prev.raised;
        const minute = Math.floor(clock.minuteOfDay);
        const held = clock.holding !== null;
        if (raised === prev.raised && minute === prev.minuteOfDay && held === prev.held) return;
        watch.setState({ raised, minuteOfDay: minute, held });
      },
    }),
    exposeDebug('map', {
      discoverAll: () => map.setState({ discovered: places.map((p) => p.id) }),
    }),
    exposeDebugState('map', () => map.getState()),
    exposeDebugState('watch', () => watch.getState()),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
