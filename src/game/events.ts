import type { InteractKind } from '@content/schemas/interaction.schema';
import type { ItemId, ItemUse } from '@content/schemas/item.schema';
import type { WeatherId } from '@content/schemas/weather.schema';
import type { SurfaceId } from '@content/world/surfaces';
import type { EventBus } from '@engine/core/events';
import { createEventBus } from '@engine/core/events';

/** Why a creature left the world (`creature:despawned`). */
export type DespawnReason = 'dawn' | 'dormant' | 'repelled' | 'withdrawn' | 'story' | 'debug';

/** A world position in an event payload (a fresh plain object per event; events are rare). */
export type Vec3 = { readonly x: number; readonly y: number; readonly z: number };

/**
 * Every game event (ARCHITECTURE §8). Naming: `domain:verb-past`. Each phase adds the events it
 * introduces here and documents them in §8.
 */
export type GameEvents = {
  /** Something audible happened: AI hearing (P13) checks `radius` against distance (GDD §7.4). */
  'noise:emitted': {
    readonly pos: Vec3;
    readonly radius: number;
    readonly source: 'player' | 'object' | 'radio' | 'creature';
  };
  /**
   * A footfall (P2.6): once per stride while grounded, when `sim.stepPhase` crosses a whole
   * number (also the head-bob's lowest point). Feet alternate. Audio picks the sound (P9).
   */
  'player:footstep': {
    readonly pos: Vec3;
    readonly surface: SurfaceId;
    readonly speedMps: number;
    readonly foot: 'left' | 'right';
  };
  /** The torch was switched on or off (P2.7). */
  'flashlight:toggled': { readonly on: boolean };
  /** A low torch was shaken back to full beam for a few seconds (P2.7, GDD §7.2). */
  'flashlight:shaken': { readonly boostS: number };
  /** The player left the ground in a jump (fired from the fixed step). */
  'player:jumped': { readonly pos: Vec3 };
  /**
   * The player left the playable area or fell through the ground (P4.8): the player teleports to
   * `recoverTo`, the last safe spot the bounds system recorded.
   */
  'player:out-of-bounds': {
    readonly pos: Vec3;
    readonly recoverTo: Vec3;
    readonly reason: 'outside' | 'below-ground';
  };
  /** The clock passed a whole hour (P6.1); `hour` 0–23 of game day `day`. */
  'time:hour': { readonly hour: number; readonly day: number };
  /** Dusk: night `night` begins (0 = the Prologue's). */
  'time:dusk': { readonly night: number };
  /** Dawn: night `night` is over. */
  'time:dawn': { readonly night: number };
  /** Midnight: game day `day` begins, during night `night`. */
  'time:midnight': { readonly day: number; readonly night: number };
  /** The clock stopped at a hold (`broadcast`: the 23:55 hold) and waits for its release. */
  'time:held': { readonly id: string; readonly minuteOfDay: number };
  /**
   * The clock jumped (a load, the narrative, debug): no crossings are reported for a jump, so
   * listeners that follow time smoothly (sky, environment) snap instead.
   */
  'time:set': { readonly minutes: number; readonly day: number; readonly night: number };
  /**
   * The weather began to change (P7.1): toward `to` over `blendS` real seconds (0: at once).
   * `cause`: the night's schedule, the Director (or `?weather=`), a load, or a clock jump.
   */
  'weather:changed': {
    readonly from: WeatherId;
    readonly to: WeatherId;
    readonly blendS: number;
    readonly cause: 'schedule' | 'director' | 'load' | 'jump';
  };
  /**
   * Lightning struck (P7.6) toward compass `bearingDeg` (0 north, 90 east), `distanceM` from the
   * player; `intensity` is its flash (1 at the tuning's reference distance). `cause`: the
   * weather's own strikes or the Director's.
   */
  'lightning:struck': {
    readonly bearingDeg: number;
    readonly distanceM: number;
    readonly intensity: number;
    readonly cause: 'weather' | 'director';
  };
  /** A strike's thunder reaches the player, `distanceM` / the speed of sound after it (P9 plays it). */
  'lightning:thundered': {
    readonly bearingDeg: number;
    readonly distanceM: number;
    /** 0–1: full near, falling with distance. */
    readonly loudness: number;
  };
  /**
   * The Director puts the streetlights out toward (x, z) (P8.6; GDD §9.1 "a streetlight dies in
   * sequence"): lamps within `radiusM` die one after another, nearest first, each with a stutter.
   */
  'director:lights-out': {
    readonly x: number;
    readonly z: number;
    readonly radiusM?: number;
    readonly intervalS?: number;
  };
  /** The lamps put out come back (P15.5: after the broadcast), over `fadeS`. */
  'director:lights-on': { readonly fadeS?: number };
  /**
   * The Midnight Broadcast began (P15.5, GDD §4): radios on everywhere, the Listeners stir, the
   * town turns to the Other Kalaghat.
   */
  'broadcast:started': { readonly night: number };
  /** The player heard their own name read, ears open (GDD §2.4 rule 1): time and courage lost. */
  'broadcast:name-heard': { readonly night: number };
  /** The Director's pacing changed (P14.2, GDD §9): Relax → Build → Peak → Fade. */
  'director:paced': {
    readonly from: 'relax' | 'build' | 'peak' | 'fade';
    readonly to: 'relax' | 'build' | 'peak' | 'fade';
    readonly reason: string;
  };
  /**
   * A scare happened (P9.8; the Horror Director's scares from P14, the slice's reveal now): the
   * music answers with its stinger (`content/audio/music.ts`).
   */
  'scare:triggered': {
    readonly scareId: string;
    /** The fear spike it gives, BPM (P14.1; absent: `FEAR_TUNING.impulse.scare`). */
    readonly fear?: number;
    /** The music's answer (P14.3; absent: the content's map, else its fallback). */
    readonly stinger?: 'rise' | 'hit' | 'none';
  };
  /**
   * Fear reached panic (P14.1, GDD §7.8): 1.2 s of coarse look, the head jerked toward the last
   * sound; `torchDropped` when the beam flickered out with it.
   */
  'fear:panicked': { readonly bpm: number; readonly torchDropped: boolean };
  /**
   * A door (P10.4, `game/world/door-system.ts`; `id` its EntityId) began to swing open: `pos` on
   * its hinge line. Its sound and a `noise:emitted` go with it.
   */
  'door:opened': {
    readonly id: string;
    readonly pos: Vec3;
    /** The chance it creaks (its prefab's, else `DOOR_TUNING.creakChance`). */
    readonly creak: number;
  };
  /** A door's leaf met its frame at the end of a swing shut (`pos` at its latch edge). */
  'door:closed': { readonly id: string; readonly pos: Vec3 };
  /** A door slammed shut (the Director, P14): a loud close at the latch, heard further off. */
  'door:slammed': { readonly id: string; readonly pos: Vec3 };
  /** Someone tried a locked door: it rattled on its latch and stayed shut. */
  'door:locked': { readonly id: string; readonly pos: Vec3 };
  /**
   * The player used a POI's interactable spot (P11.1, `content/interaction/spots.ts`): `id` its
   * EntityId, `tag` the prefab's kind for it (`bell`, `phone`…). The story (P15) and the
   * protections (P14: bells) answer it.
   */
  'interactable:used': {
    readonly id: string;
    readonly kind: InteractKind;
    readonly tag: string;
    readonly pos: Vec3;
  };
  /**
   * The player picked up `count` of an item lying in the world (P11.3): `entityId` the pickup's
   * (`<poi>/item:<id>`), `pos` where it lay.
   */
  'item:picked': {
    readonly itemId: ItemId;
    readonly entityId: string;
    readonly count: number;
    readonly pos: Vec3;
  };
  /** Something didn't fit: the jhola's slots are full (P11.3; the UI says so). */
  'inventory:full': { readonly itemId: ItemId };
  /**
   * An item was used from the jhola (P11.3) and its behaviour is someone else's: `use` names it
   * (`equipRadio`: P11.7; `lightMatch`, `placeDiya`, `driveNail`, `pourSalt`: P11.9).
   */
  'item:used': { readonly itemId: ItemId; readonly use: ItemUse };
  /**
   * Two items were combined by a recipe (P11.3, `content/items/recipes.ts`): `makes` an item, or
   * `loads` a cell into the torch (the flashlight refills) or the radio (P11.7).
   */
  'item:combined': {
    readonly a: ItemId;
    readonly b: ItemId;
    readonly makes: ItemId | null;
    readonly loads: 'torch' | 'radio' | null;
  };
  /** A story flag changed (P11.5: a hidden detail found; P15's narrative). */
  'flag:set': { readonly key: string; readonly value: boolean | number | string };
  /** An objective opened in the diary (P15.1: its prerequisites done, its condition met). */
  'objective:started': { readonly id: string };
  /** An objective was done (P15.1); its flags are set right after. */
  'objective:done': { readonly id: string };
  /**
   * A chapter began (P15.4): a new game's first (`first`: no autosave), a dawn's next, a skip's.
   * Its card shows; the Director takes its profile.
   */
  'chapter:started': { readonly id: string; readonly night: number; readonly first: boolean };
  /** A chapter's end came (P15.4): its dawn begins, the world fading to the next one's card. */
  'chapter:ended': { readonly id: string; readonly next: string };
  /** A scripted sequence began (P15.3). */
  'sequence:started': { readonly id: string };
  /** A scripted sequence ended: ran out, or was skipped (debug, or a load found it running). */
  'sequence:ended': { readonly id: string; readonly skipped: boolean };
  /** The Vetala asked the night's riddle (P15.7): its words are on the dial. */
  'riddle:asked': { readonly night: number };
  /**
   * The riddle was met (P15.7): `right` / `wrong` (nights 1–4); Night 5's `meri`, `uski`, `third`
   * (silence, then the Third Call answered), `empty` (silence without the tales), `haan` (the
   * Nishi answered: the secret ending).
   */
  'riddle:answered': {
    readonly night: number;
    readonly outcome: 'right' | 'wrong' | 'meri' | 'uski' | 'third' | 'empty' | 'haan';
  };
  /** A tale was collected (P15.6: a ghost broadcast heard through; tapes, letters later). */
  'tale:collected': {
    readonly taleId: string;
    readonly via: 'radio' | 'tape' | 'letter' | 'world';
  };
  /** Vikram jotted a note in his diary (P15.1). */
  'note:added': { readonly id: string };
  /** A hidden detail was found on an examined item (P11.5); its flag is set with it. */
  'examine:discovered': { readonly itemId: ItemId; readonly detailId: string };
  /**
   * The radio was switched on or off by the player, or its cell died (P11.7). On, it's heard 8 m
   * off (`noise:emitted` pulses) and warns of creatures with static; off, it's silent (GDD §7.3).
   */
  'radio:switched': { readonly on: boolean; readonly cause: 'player' | 'dead' };
  /** The set came onto a station's programme (P16.1: the story hears what's tuned). */
  'radio:tuned': { readonly stationId: string };
  /**
   * The player covered or uncovered their ears (P11.7, hold V, GDD §7.3): all audio muffled; P14
   * reads it (fear calms; a name isn't heard, the Nishi's call is broken).
   */
  'player:ears-covered': { readonly covered: boolean };
  /**
   * The player placed a folk protection (P11.9, GDD §7.6): a diya (lit or not), salt, a nail.
   * `id` its ward's (`diya:1`, `salt:2`, `nail:3`).
   */
  'protection:placed': {
    readonly id: string;
    readonly source: 'diya' | 'nail' | 'salt';
    readonly pos: Vec3;
  };
  /** A protection stopped holding: its time ran out, or rain put a diya out or wore salt away. */
  'protection:ended': {
    readonly id: string;
    readonly source: 'diya' | 'nail' | 'salt' | 'mashaal';
    readonly cause: 'expired' | 'rain' | 'burnt';
  };
  /** A placed diya was lit (its safe circle and lamp begin). */
  'diya:lit': { readonly id: string; readonly pos: Vec3 };
  /** A locked door was unlocked with a key the player carries (P11.10). */
  /** A door unlocked for good: with a key, or by the story (P17: `itemId` null, `pos` unused). */
  'door:unlocked': { readonly id: string; readonly pos: Vec3; readonly itemId: ItemId | null };
  /** The story switched a POI lamp (P17, `content/narrative/lamps.ts`): `<poi>/light:<id>`. */
  'lamp:switch': { readonly id: string; readonly on: boolean };
  /** On the mast's ladder (P17.4): he got on, reached its top, or stepped off at its foot. */
  'ladder:entered': Record<string, never>;
  'ladder:top': Record<string, never>;
  'ladder:left': { readonly at: 'foot' | 'story' };
  /** The memory of 1986 began or ended (P17.3): every POI lamp lit, or back as it was. */
  'world:memory': { readonly on: boolean };
  /** A mashaal was lit at a pyre (P17.2): it burns `burnS`. */
  'mashaal:lit': { readonly burnS: number };
  /** The mashaal burnt down and is spent (P17.2). */
  'mashaal:burnt': Record<string, never>;
  /** A combination lock's wheels read its code (P17.1): it springs open. */
  'lock:opened': { readonly id: string; readonly pos: Vec3 };
  /** A pickup was taken whole (P11.10's world deltas: it won't lie there again). */
  'pickup:taken': { readonly entityId: string };
  /** The player tried a locked container without its key (P11.10). */
  'container:locked': { readonly id: string; readonly pos: Vec3 };
  /** A container gave up the last of its items (P11.10). */
  'container:emptied': { readonly id: string };
  /**
   * A Deep Sthaan's diya was lit for the first time (P12.4): `poi` the shrine's POI; its lamp
   * burns from now on (the world deltas' `lit`).
   */
  'shrine:lit': { readonly poi: string; readonly pos: Vec3 };
  /**
   * The player died (GDD §7.7): `cause` a creature's id, `fall`, or `debug` (`__DS__.kill`). The
   * flow goes to `dead` (P12.7); P13–P14's creatures emit it.
   */
  'player:died': {
    readonly cause: string;
    readonly pos: Vec3;
    /** Where the killer was (P14.8: the death sequence faces it), when there was one. */
    readonly from?: Vec3;
  };
  /**
   * The midnight broadcast is over (GDD §5): the autosave listens (P12.4); P15's broadcasts emit
   * it.
   */
  'broadcast:ended': { readonly night: number };
  /** The game was saved (P12.4): a shrine's slot, or the autosave (`auto`: dusk, a broadcast). */
  'game:saved': { readonly slot: string; readonly auto: boolean };
  /** A paper in the world was read (P11.6): filed in the letters folder; the reader opens it. */
  'document:found': { readonly documentId: string; readonly entityId: string };
  /** A creature came into the world (P13.6): `id` its EntityId (`creature:chudail-1`). */
  'creature:spawned': { readonly id: string; readonly kind: string; readonly pos: Vec3 };
  /**
   * A creature left the world: dawn, too far (dormant), repelled, withdrawn by the Director's Fade
   * (P14.2), a debug call, a new session.
   */
  'creature:despawned': {
    readonly id: string;
    readonly kind: string;
    readonly reason: DespawnReason;
  };
  /** A creature's brain changed state (P13.7): leaf states, `reason` the transition's. */
  'creature:state-changed': {
    readonly id: string;
    readonly kind: string;
    readonly from: string;
    readonly to: string;
    readonly reason: string;
  };
  /** A creature was driven off (GDD §7.6): a nail brandished, a bell rung, a ward. */
  'creature:repelled': {
    readonly id: string;
    readonly kind: string;
    readonly by: 'iron' | 'bell' | 'ward' | 'debug';
  };
  /** A creature opened a hide spot looking for the player (`found`: they were in it). */
  'creature:searched': {
    readonly id: string;
    readonly spotId: string;
    readonly found: boolean;
  };
  /**
   * A creature was held where it stands (P14.2b): a temple bell (GDD §7.6, 4 s), the focus beam on
   * a Pishach (3 s), a debug call.
   */
  'creature:stunned': {
    readonly id: string;
    readonly kind: string;
    readonly by: 'bell' | 'beam' | 'debug';
    readonly seconds: number;
  };
  /** A Pishach's blow wounded the player (GDD §7.7): a limp for a minute; a second blow kills. */
  'player:wounded': { readonly by: string; readonly seconds: number };
  /** The wound healed. */
  'player:healed': Record<string, never>;
  /**
   * A temple bell was rung (P14.2b, GDD §7.6): heard 40 m off; creatures within 25 m are stunned
   * (`stunned`, how many) the first time it rings each night (`stuns`).
   */
  'bell:rung': {
    readonly id: string;
    readonly pos: Vec3;
    readonly stuns: boolean;
    readonly stunned: number;
  };
  /**
   * A Listener grabbed the player during the broadcast (P14.6, GDD §7.7): a cold freeze, fear to
   * the max, and they're shunted `to` (30 m back, into darkness). `pos` where the grab happened.
   */
  'listener:grabbed': { readonly pos: Vec3; readonly to: Vec3 };
  /** The Listeners woke for the broadcast (`active`), or went still again (P14.6). */
  'listeners:changed': { readonly active: boolean };
  /** A creature caught the player (`pos` its own): the scream, then `player:died` (P13.7). */
  /** A creature caught the player; `spared` (P17.1: Kamini pacified) screams and lets go. */
  'creature:caught': {
    readonly id: string;
    readonly kind: string;
    readonly pos: Vec3;
    readonly spared?: boolean;
  };
  /** The lure (GDD §8.1): a baby's crying from `pos`, where she waits nearby. */
  'creature:lured': { readonly id: string; readonly pos: Vec3 };
  /** The player got into a hide spot (P13.7; P14.7's full hiding adds peeking, held breath). */
  'hide:entered': { readonly spotId: string; readonly kind: string; readonly pos: Vec3 };
  /**
   * Hidden, the player began or stopped holding their breath (P14.7, GDD §7.5), or gasped after
   * 8 s (`gasped`: heard 6 m off).
   */
  'hide:breath': { readonly holding: boolean; readonly gasped: boolean };
  /** The player came out of a hide spot (or was pulled out: `pulled`). */
  'hide:left': { readonly spotId: string; readonly pulled: boolean };
  /**
   * Play a recorded sound (P14.2b; `game/audio/oneshots.ts`): `asset` a sound asset id
   * (`sfx/…`), at `pos` (null: at the listener), with a falloff (`near`, `voice` (default), `far`).
   * Scares, creatures' calls and bells ask through this.
   */
  'sound:requested': {
    readonly asset: string;
    readonly pos: Vec3 | null;
    readonly gain?: number;
    readonly falloff?: 'near' | 'voice' | 'far';
  };
  /**
   * A sound loops at a place, or stops (P16.1, the story's `narrative.loops`): a recorded asset
   * (`sfx/…`) or a synth loop (`synth:phone-ring`, `synth:engine-idle`).
   */
  'sound:loop': {
    readonly id: string;
    readonly on: boolean;
    readonly sound: string;
    readonly pos: Vec3;
    readonly gain: number;
    readonly falloff: 'near' | 'voice' | 'far';
  };
  /** Fire one of the ambience's synthesized calls now (P14.3: `shot:dog`, `shot:owl`…). */
  'ambience:shot': { readonly id: string };
  /**
   * The Nishi called (P14.5, GDD §7.9): call `n` (1, 2; 3 only in a story moment) in `voice`
   * from `pos`. For a while after it, turning or walking toward it is fatal.
   */
  'nishi:called': { readonly voice: string; readonly n: number; readonly pos: Vec3 };
  /** A Nishi's calls ended: the player kept away (`survived`), covered their ears, or was taken. */
  'nishi:ended': { readonly how: 'survived' | 'broken' | 'taken' };
  /** The player touched down after being airborne. */
  'player:landed': {
    readonly pos: Vec3;
    /** Fall speed at impact, m/s (positive). */
    readonly fallSpeedMps: number;
    readonly surface: SurfaceId;
  };
};

export type GameEventBus = EventBus<GameEvents>;

/** One bus per running game, created by GameRoot and passed to the systems that need it. */
export function createGameEvents(): GameEventBus {
  return createEventBus<GameEvents>();
}
