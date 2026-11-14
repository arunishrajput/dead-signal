import { ITEMS } from '@content/items/items';
import type { ItemId } from '@content/schemas/item.schema';
import { ItemIdSchema } from '@content/schemas/item.schema';
import { CHAPTER_IDS } from '@content/schemas/narrative.schema';
import { PACINGS } from '@content/tuning/director';
import { INVENTORY_TUNING } from '@content/tuning/inventory';
import type { SaveSlice } from '@engine/save/types';
import type { CreatureRoster } from '@game/ai/creature-roster';
import { CreatureSaveSchema } from '@game/ai/creature-roster';
import type { Director } from '@game/ai/director/director';
import type { FearState } from '@game/ai/fear/fear';
import type { PlayerHabits } from '@game/ai/habits';
import { AiHabitsSaveSchema, emptyHabitsSave, habitsFromSave, habitsToSave } from '@game/ai/habits';
import type { Inventory } from '@game/items/inventory';
import type { Flashlight } from '@game/player/flashlight';
import type { PlayerPose } from '@game/player/pose';
import type { RadioItemState } from '@game/radio/radio-item';
import type { FlagsStore } from '@game/stores/flags.store';
import type { InventoryStore } from '@game/stores/inventory.store';
import type { JournalStore } from '@game/stores/journal.store';
import type { MapStore } from '@game/stores/map.store';
import type { StoryStore } from '@game/stores/story.store';
import type { WorldDeltasStore } from '@game/stores/world-deltas.store';
import { z } from 'zod';

/**
 * The game's save slices (ARCHITECTURE §17) over the state GameRoot and the app own. Each is a
 * small adapter: snapshot out, validated snapshot in. The clock and weather slices live with
 * their systems (`game/atmosphere/time.ts`, `weather.ts`).
 */

const finite = z.number().finite();
const DEG = 180 / Math.PI;

// --- player ---------------------------------------------------------------------------------

const PlayerSaveSchema = z.object({
  feet: z.tuple([finite, finite, finite]),
  yawDeg: finite,
  torch: z.object({ on: z.boolean(), charge: z.number().min(0).max(1) }),
});
export type PlayerSave = z.output<typeof PlayerSaveSchema>;

/**
 * Where the player stands and faces, and the torch. Deserializing moves the pose, which the
 * player spawns from (stance and pitch start fresh: standing, level).
 */
export function createPlayerSlice(pose: PlayerPose, torch: Flashlight): SaveSlice<PlayerSave> {
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return {
    key: 'player',
    version: 1,
    schema: PlayerSaveSchema,
    serialize: () => ({
      feet: [r3(pose.x), r3(pose.y), r3(pose.z)],
      yawDeg: r3(pose.yawRad * DEG),
      torch: { on: torch.on, charge: torch.charge },
    }),
    deserialize: (data) => {
      [pose.x, pose.y, pose.z] = data.feet;
      pose.yawRad = data.yawDeg / DEG;
      torch.on = data.torch.on;
      torch.charge = data.torch.charge;
    },
  };
}

// --- inventory ------------------------------------------------------------------------------

const StackSchema = z.object({
  item: ItemIdSchema,
  count: z.number().int().positive(),
  charges: z.number().int().nonnegative().nullable(),
});
const InventorySaveSchema = z.object({
  slots: z.array(StackSchema.nullable()),
  equipment: z.array(ItemIdSchema),
  pouch: z.array(ItemIdSchema),
  letters: z.array(z.string()),
  tales: z.array(z.string()),
});
export type InventorySave = z.output<typeof InventorySaveSchema>;

/**
 * What the player carries, as the jhola holds it. Items this build doesn't know (renamed or
 * removed content) are dropped on load rather than failing the save; the slot count follows the
 * tuning (extra slots are cut, missing ones empty).
 */
export function createInventorySlice(store: InventoryStore): SaveSlice<InventorySave> {
  const known = (id: ItemId): boolean => ITEMS.has(id);
  return {
    key: 'inventory',
    version: 1,
    schema: InventorySaveSchema,
    serialize: () => {
      const inv = store.getState();
      return {
        slots: inv.slots.map((s) =>
          s ? { item: s.item, count: s.count, charges: s.charges } : null,
        ),
        equipment: [...inv.equipment],
        pouch: [...inv.pouch],
        letters: [...inv.letters],
        tales: [...inv.tales],
      };
    },
    deserialize: (data) => {
      const slots = Array.from({ length: INVENTORY_TUNING.slots }, (_, i) => {
        const s = data.slots[i] ?? null;
        return s && known(s.item) ? s : null;
      });
      const inv: Inventory = {
        slots,
        equipment: data.equipment.filter(known),
        pouch: data.pouch.filter(known),
        letters: data.letters,
        tales: data.tales,
      };
      store.setState(inv, true);
    },
  };
}

// --- world deltas ---------------------------------------------------------------------------

const WorldSaveSchema = z.object({
  unlocked: z.array(z.string()),
  taken: z.array(z.string()),
  emptied: z.array(z.string()),
  lit: z.array(z.string()),
});
export type WorldSave = z.output<typeof WorldSaveSchema>;

/**
 * How the player changed the world (P11.10): doors unlocked, pickups taken, containers emptied;
 * v2 (P12.4) adds the Deep Sthaan shrines lit.
 */
export function createWorldSlice(store: WorldDeltasStore): SaveSlice<WorldSave> {
  return {
    key: 'world',
    version: 2,
    schema: WorldSaveSchema,
    serialize: () => {
      const { unlocked, taken, emptied, lit } = store.getState();
      return { unlocked: [...unlocked], taken: [...taken], emptied: [...emptied], lit: [...lit] };
    },
    deserialize: (data) => store.setState(data, true),
    migrations: {
      // v1 → v2: no shrine had been lit.
      1: (old) => ({ ...(typeof old === 'object' && old !== null ? old : {}), lit: [] }),
    },
  };
}

// --- narrative ------------------------------------------------------------------------------

const NarrativeSaveSchema = z.object({
  flags: z.record(z.string(), z.union([z.boolean(), finite, z.string()])),
  /** Places found on Bhola's map (POI ids, in order). */
  discovered: z.array(z.string()),
  /** The diary (P15.1): objectives that aren't locked, the order they opened, the notes. */
  objectives: z.record(z.string(), z.enum(['active', 'done'])),
  opened: z.array(z.string()),
  notes: z.array(z.string()),
});
export type NarrativeSave = z.output<typeof NarrativeSaveSchema>;

/**
 * The story so far: its flags, the places found on the map and the diary. v1 (P12.3) was flags
 * and places; v2 (P15.1) adds the objectives and notes (re-evaluated from the flags at the next
 * tick, so an older save opens what it has earned).
 */
export function createNarrativeSlice(
  flags: FlagsStore,
  map: MapStore,
  journal: JournalStore,
): SaveSlice<NarrativeSave> {
  return {
    key: 'narrative',
    version: 2,
    schema: NarrativeSaveSchema,
    serialize: () => {
      const j = journal.getState();
      return {
        flags: { ...flags.getState() },
        discovered: [...map.getState().discovered],
        objectives: { ...j.objectives },
        opened: [...j.opened],
        notes: [...j.notes],
      };
    },
    deserialize: (data) => {
      flags.setState(data.flags, true);
      map.setState({ discovered: data.discovered });
      journal.setState(
        { objectives: data.objectives, opened: data.opened, notes: data.notes },
        true,
      );
    },
    migrations: {
      // v1 → v2: an empty diary.
      1: (old) => ({
        ...(typeof old === 'object' && old !== null ? old : {}),
        objectives: {},
        opened: [],
        notes: [],
      }),
    },
  };
}

// --- the story ------------------------------------------------------------------------------

const StorySaveSchema = z.object({
  /** Once-only triggers that have fired (P15.2). */
  fired: z.array(z.string()),
  /** The sequence running when saved (P15.3): skipped to its end on load. */
  running: z.string().nullable().default(null),
  /** The chapter last started (P15.4): its card and autosave aren't repeated on load. */
  chapter: z.enum(CHAPTER_IDS).nullable().default(null),
});
export type StorySave = z.output<typeof StorySaveSchema>;

/** The story's progress: the once-only triggers fired (P15.2), the sequence running (P15.3), the chapter last started (P15.4). */
export function createStorySlice(story: StoryStore): SaveSlice<StorySave> {
  return {
    key: 'story',
    version: 1,
    schema: StorySaveSchema,
    serialize: () => {
      const { fired, running, chapter } = story.getState();
      return { fired: [...fired], running, chapter };
    },
    deserialize: (data) =>
      story.setState({ fired: data.fired, running: data.running, chapter: data.chapter }),
  };
}

// --- the radio ------------------------------------------------------------------------------

const RadioSaveSchema = z.object({ freqKhz: finite, charge: z.number().min(0).max(1) });
export type RadioSave = z.output<typeof RadioSaveSchema>;

/** The radio's dial and cell (it loads switched off and lowered). */
export function createRadioSlice(state: RadioItemState): SaveSlice<RadioSave> {
  return {
    key: 'radio',
    version: 1,
    schema: RadioSaveSchema,
    serialize: () => ({ freqKhz: state.freqKhz, charge: state.charge }),
    deserialize: (data) => {
      state.freqKhz = data.freqKhz;
      state.charge = data.charge;
    },
  };
}

// --- fear -----------------------------------------------------------------------------------

const FearSaveSchema = z.object({
  bpm: z.number().min(0).max(300),
  aloneS: z.number().min(0),
});
export type FearSave = z.output<typeof FearSaveSchema>;

/**
 * Fear (P14.1, GDD §7.8): the heart rate and how long the player has been alone in the dark.
 * Spikes, a sighting's hold and panic start fresh on a load.
 */
export function createFearSlice(fear: FearState): SaveSlice<FearSave> {
  return {
    key: 'fear',
    version: 1,
    schema: FearSaveSchema,
    serialize: () => ({ bpm: fear.bpm, aloneS: fear.aloneS }),
    deserialize: (data) => {
      fear.bpm = data.bpm;
      fear.target = data.bpm;
      fear.aloneS = data.aloneS;
      fear.spike = 0;
      fear.seenHoldS = 0;
      fear.panicS = 0;
      fear.panicCooldownS = 0;
    },
  };
}

// --- the Director ---------------------------------------------------------------------------

const DirectorSaveSchema = z.object({
  clockS: z.number().min(0),
  pacing: z.enum(PACINGS),
  stateS: z.number().min(0),
  stateLenS: z.number().min(0),
  lastScareAtS: z.number().nullable(),
  lastMajorAtS: z.number().nullable(),
  lastJumpAtS: z.number().nullable(),
  played: z.record(z.string(), z.number()),
  chudailNextAtS: z.number(),
  // P14.5: added inside v1 (optional: v1 saves from before it load with no Nishi yet).
  lastNishiAtS: z.number().nullable().optional(),
  // P14.4: likewise.
  packNextAtS: z.number().optional(),
});
export type DirectorSaveData = z.output<typeof DirectorSaveSchema>;

/**
 * The Horror Director (P14.2, GDD §9): its clock, pacing state, the budgets' last times and when
 * each scare last played, so a load can't replay a scare or a jump too soon. Tension and the
 * 20 s quiet after a load start fresh; deaths (the mercy) are counted outside saves.
 */
export function createDirectorSlice(director: Director): SaveSlice<DirectorSaveData> {
  return {
    key: 'director',
    version: 1,
    schema: DirectorSaveSchema,
    serialize: () => director.save(),
    deserialize: (data) => director.load(data),
  };
}

// --- AI -------------------------------------------------------------------------------------

// An object, so later versions add fields beside the habits and the creatures.
const AiSaveSchema = z.object({
  habits: AiHabitsSaveSchema,
  creatures: z.array(CreatureSaveSchema),
});
export type AiSave = z.output<typeof AiSaveSchema>;

/**
 * The creatures (GDD §8.1 "She learns"): the player's habits, which outlive a night, and the
 * creatures abroad. v1 (P12.3) was an empty stub; v2 (P13.3) adds the habits; v3 (P13.6) the
 * creatures (kind, place, heading), respawned there when the scene mounts.
 */
export function createAiSlice(habits: PlayerHabits, roster: CreatureRoster): SaveSlice<AiSave> {
  return {
    key: 'ai',
    version: 3,
    schema: AiSaveSchema,
    serialize: () => ({ habits: habitsToSave(habits), creatures: roster.save() }),
    deserialize: (data) => {
      habitsFromSave(habits, data.habits);
      roster.restore(data.creatures);
    },
    migrations: {
      // v1 → v2: nothing had been learned yet.
      1: (old) => ({
        ...(typeof old === 'object' && old !== null ? old : {}),
        habits: emptyHabitsSave(),
      }),
      // v2 → v3: no creature was saved.
      2: (old) => ({ ...(typeof old === 'object' && old !== null ? old : {}), creatures: [] }),
    },
  };
}
