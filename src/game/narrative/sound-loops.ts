import type { SoundLoop } from '@content/schemas/sound-loop.schema';
import type { GameEventBus } from '@game/events';
import type { Point } from './actions';
import type { StoryContext } from './conditions';
import { evalCondition } from './conditions';

export type SoundLoops = {
  /** Re-evaluates every loop's condition; starts and stops them (emits `sound:loop`). */
  update(): void;
  /** Stops every loop (the scene's end). */
  stopAll(): void;
  /** The loops on now. */
  readonly on: () => readonly string[];
};

/**
 * The story's loops at places (P16.1, `content/audio/loops.ts`): each sounds while its `when`
 * holds (always without one). Emits `sound:loop` on each change, for the audio's loop player; a
 * loop whose point isn't in this level never starts.
 */
export function createSoundLoops(
  defs: readonly SoundLoop[],
  deps: {
    readonly events: GameEventBus;
    readonly context: () => StoryContext;
    readonly point: (target: SoundLoop['at']) => Point | null;
  },
): SoundLoops {
  const on = new Set<string>();
  const points = new Map<string, Point | null>();
  const pointOf = (def: SoundLoop): Point | null => {
    if (!points.has(def.id)) points.set(def.id, deps.point(def.at));
    return points.get(def.id) ?? null;
  };
  const emit = (def: SoundLoop, playing: boolean, pos: Point): void => {
    if (playing) on.add(def.id);
    else on.delete(def.id);
    const { id, sound, gain, falloff } = def;
    deps.events.emit('sound:loop', { id, on: playing, sound, pos, gain, falloff });
  };
  return {
    update() {
      const ctx = deps.context();
      for (const def of defs) {
        const due = !def.when || evalCondition(def.when, ctx);
        if (due === on.has(def.id)) continue;
        const pos = pointOf(def);
        if (pos) emit(def, due, pos);
      }
    },
    stopAll() {
      for (const def of defs) {
        const pos = pointOf(def);
        if (on.has(def.id) && pos) emit(def, false, pos);
      }
    },
    on: () => [...on],
  };
}
