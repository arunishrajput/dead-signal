import { z } from 'zod';
import type { CreatureKind } from './creature';
import { CREATURE_KINDS } from './creature';
import type { CreatureRuntime } from './creature-runtime';

/** A creature as a save holds it (P13.6, the AI slice v3): what it is and where it was. */
export const CreatureSaveSchema = z.object({
  kind: z.enum(CREATURE_KINDS as [CreatureKind, ...CreatureKind[]]),
  pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  yawDeg: z.number().finite(),
});
export type CreatureSave = z.output<typeof CreatureSaveSchema>;

/**
 * The creatures in the world across a save and a load (GDD §8.1: in some form she's always out at
 * night). `save` lists the near and far ones of the running runtime; `restore` keeps a loaded list
 * until the runtime starts (`take` at its mount), which respawns them where they were.
 */
export type CreatureRoster = {
  save(): CreatureSave[];
  restore(list: readonly CreatureSave[]): void;
  /** The loaded list, once (the runtime's mount). */
  take(): CreatureSave[];
};

export function createCreatureRoster(port: {
  readonly current: CreatureRuntime | null;
}): CreatureRoster {
  let pending: CreatureSave[] = [];
  return {
    save() {
      const runtime = port.current;
      if (!runtime) return [...pending];
      return runtime.list().map((s) => ({
        kind: s.kind,
        pos: [s.mover.x, s.mover.y, s.mover.z] as [number, number, number],
        yawDeg: (s.mover.yawRad * 180) / Math.PI,
      }));
    },
    restore(list) {
      pending = list.map((c) => ({ ...c, pos: [...c.pos] as [number, number, number] }));
    },
    take() {
      const out = pending;
      pending = [];
      return out;
    },
  };
}
