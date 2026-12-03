import { isFlagKey } from '@content/narrative/flags';
import { GENERATOR_TUNING } from '@content/tuning/generator';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebugState } from '@engine/debug/ds';
import type { GameEventBus, Vec3 } from '@game/events';
import type { InventoryService } from '@game/items/inventory-service';
import { crank, createCranking, startCranking, tickCranking } from './generator';
import type { Narrative } from './narrative';

const T = GENERATOR_TUNING;

/**
 * The station's generator (P17.4): used without fuel or the starting handle, he notes what it
 * wants; fuelled (`flag:n5.fuel`) and with the handle carried, the first crank sets its flywheel
 * turning and it coughs on a beat (`synth:engine-cough` from the engine), and each crank answers a
 * cough or misses (`generator` spot presses); caught, `flag:n5.power` (the story takes it: the
 * lamps, the engine's loop, Vikram's line). `narrative.generator` (update) keeps the beat.
 * Debug: `__DS__.state().generator` (on, hits, s since the last cough, its crank taken).
 */
export function attachGenerator(deps: {
  readonly scheduler: Scheduler;
  readonly events: GameEventBus;
  readonly narrative: Narrative;
  readonly inventory: InventoryService;
}): () => void {
  const { events, narrative, inventory } = deps;
  const c = createCranking();
  let nowS = 0;
  let at: Vec3 | null = null;
  const sound = (asset: string, gain: number): void => {
    events.emit('sound:requested', { asset, pos: at, gain, falloff: 'voice' });
  };
  const note = (id: string): void => narrative.addNote(id);
  const flag = (key: string): boolean => narrative.flag(key) === true;

  const removers = [
    events.on('interactable:used', (e) => {
      if (e.tag !== 'generator' || flag('flag:n5.power')) return;
      at = { x: e.pos.x, y: e.pos.y, z: e.pos.z };
      if (!flag('flag:n5.fuel')) {
        note('note:n5.no-fuel');
        return;
      }
      if (inventory.count('item:crank-handle') === 0) {
        note('note:n5.no-crank');
        return;
      }
      if (!c.on) {
        startCranking(c, nowS, T);
        sound('sfx/latch-metal-01', 0.8);
        note('note:n5.crank');
        return;
      }
      const result = crank(c, nowS, T);
      if (result === 'miss') sound('synth:engine-stall', 0.7);
      else sound('sfx/latch-metal-01', 0.8);
      if (result === 'caught' && isFlagKey('flag:n5.power')) narrative.setFlag('flag:n5.power');
    }),
    deps.scheduler.register({
      id: 'narrative.generator',
      phase: 'update',
      order: 87,
      enabled: true,
      update: (_ctx, dt) => {
        nowS += dt;
        const r = tickCranking(c, nowS, T);
        if (r === 'cough') sound('synth:engine-cough', 1);
      },
    }),
  ];
  removers.push(
    exposeDebugState('generator', () => ({
      on: c.on,
      hits: c.hits,
      sinceCoughS: Math.round((nowS - c.coughAtS) * 1000) / 1000,
      answered: c.answered,
    })),
  );
  return () => {
    for (const remove of removers) remove();
  };
}
