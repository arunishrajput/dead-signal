import type { AiLod } from '@engine/ai/lod';
import type { Mover } from '@engine/ai/steering';
import { createMover } from '@engine/ai/steering';
import type { HideKind, PlayerHabits } from './habits';
import type { CreatureMemory } from './memory';
import { createCreatureMemory } from './memory';

/**
 * The creatures that walk the navmesh (P13's Chudail; P14's Pishach). The Nishi (a voice) and the
 * Listeners (a crowd) are systems of their own, not runtime creatures.
 */
export type CreatureKind = 'chudail' | 'pishach';
export const CREATURE_KINDS: readonly CreatureKind[] = ['chudail', 'pishach'];

/** Why a creature was held in place (`creature:stunned`). */
export type StunCause = 'bell' | 'beam' | 'debug';

/** A creature's mind (P14.2b): one per creature, made by its kind (`kinds.ts`). */
export type CreatureBrain = {
  /** One brain tick (`CreaturesTuning.brainHz`). */
  tick(dtS: number): void;
  /** Iron, a bell's ward, a debug call drove it off: it flees, then leaves the world. */
  repel(): void;
  /** The Director's Fade: it slips away unless it's hunting; true if it went. */
  withdraw(): boolean;
};

export type CreatureGait = 'upright' | 'crawl';
export type CreatureAction = 'none' | 'peek' | 'scream' | 'reach' | 'search';

/**
 * One creature's hot state (ARCHITECTURE §7, §15): owned and mutated by the creature systems,
 * read by the body, the debug overlay and the radio's static; never mirrored into React or zustand.
 */
export type CreatureSim = {
  /** EntityId, `creature:<kind>-<n>`. */
  readonly id: string;
  readonly kind: CreatureKind;
  lod: AiLod;
  /** Position (feet), yaw, speed, path: stepped every frame while near. */
  readonly mover: Mover;
  gait: CreatureGait;
  action: CreatureAction;
  /** Where the head looks (the player's eye), when `looking`. */
  readonly lookAt: { x: number; y: number; z: number };
  looking: boolean;
  /** 0–1, how wrong her motion reads (the body's layers). */
  wrongness: number;
  readonly memory: CreatureMemory;
  /** Perception's latest result: the player in sight this tick (line of sight clear, in cone). */
  seesPlayer: boolean;
  /** This tick's sight weight and the strongest noise heard (0–1), for the debug overlay. */
  sight: number;
  heard: number;
  /** The brain's leaf state and its label path ("hunt/chase"). */
  state: string;
  label: string;
  /** Held in place (a door opening, a ward in the way, a stun) until this sim time. */
  holdUntilS: number;
  /** Stunned (a bell, the focus beam) until this sim time: held, and no catch or blow (P14.2b). */
  stunnedUntilS: number;
  /**
   * Its speeds × this (P14.2b; 1: as tuned): a brain's own slowing, e.g. light slowing a Pishach
   * by 20 % (GDD §8.2). Combined with gentle mode and the Director's mercy.
   */
  speedScale: number;
  /** A link (door) the mover stopped at, waiting for it to open; null when none. */
  waitingLink: string | null;
  /** Far movement: progress along a waypoint route (abstract, no body). */
  readonly far: { route: Int32Array; count: number; progressM: number };
};

export function createCreatureSim(id: string, kind: CreatureKind): CreatureSim {
  return {
    id,
    kind,
    lod: 'dormant',
    mover: createMover(),
    gait: 'upright',
    action: 'none',
    lookAt: { x: 0, y: 0, z: 0 },
    looking: false,
    wrongness: 0,
    memory: createCreatureMemory(),
    seesPlayer: false,
    sight: 0,
    heard: 0,
    state: '',
    label: '',
    holdUntilS: 0,
    stunnedUntilS: 0,
    speedScale: 1,
    waitingLink: null,
    far: { route: new Int32Array(256), count: 0, progressM: 0 },
  };
}

/** A hide spot as the creatures know it (a prefab's, P10.2): `front` is where one stands to open it. */
export type HideSpotRef = {
  readonly id: string;
  readonly kind: HideKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly frontX: number;
  readonly frontZ: number;
};

/** What creatures read about the player (refreshed by the runtime before the AI systems run). */
export type PlayerView = {
  /** Feet. */
  x: number;
  y: number;
  z: number;
  /** Eye height above the feet (standing 1.62, crouched 1.05). */
  eyeM: number;
  yawRad: number;
  crouched: boolean;
  /** 0–1 (`lightExposure`): the torch, lamps near them, the moon. */
  light01: number;
  /** The spot they hide in, or null. */
  hidden: HideSpotRef | null;
  /** False once caught (or dead): nothing hunts a dead player. */
  alive: boolean;
  /** The torch is lit (beam on, not dropping out), and its focus beam is held (P14.2b). */
  torchLit: boolean;
  torchFocused: boolean;
  /** A Pishach's first hit wounded them (GDD §7.7): the next kills. */
  wounded: boolean;
  /** Hidden but peeking out (P14.7): seen close up all the same. */
  peeking: boolean;
};

export function createPlayerView(): PlayerView {
  return {
    x: 0,
    y: 0,
    z: 0,
    eyeM: 1.62,
    yawRad: 0,
    crouched: false,
    light01: 0,
    hidden: null,
    alive: true,
    torchLit: false,
    torchFocused: false,
    wounded: false,
    peeking: false,
  };
}

/**
 * The world as a creature's brain sees it: queries and requests, implemented by the creature
 * runtime (`creature-runtime.ts`) over the navmesh, Rapier, the clock, the hide spots and the wards;
 * faked in the brains' unit tests.
 */
export type CreatureWorld = {
  readonly player: PlayerView;
  readonly habits: PlayerHabits;
  /** Sim seconds (stops while paused). */
  nowS(): number;
  /** Game hour, 0–24 (fractional). */
  hour(): number;
  /** Uniform [0, 1), seeded per session. */
  rand(): number;
  /** Paths the creature's mover to (x, y, z) on the navmesh; false when off the mesh or unreachable. */
  pathTo(sim: CreatureSim, x: number, y: number, z: number): boolean;
  /** A random reachable point on the navmesh within `radiusM` of (x, y, z), into `out`. */
  pointNear(
    x: number,
    y: number,
    z: number,
    radiusM: number,
    out: { x: number; y: number; z: number },
  ): boolean;
  /** Hide spots within `radiusM` of (x, z), nearest first, written into `out`; returns how many. */
  hideSpotsNear(x: number, z: number, radiusM: number, out: HideSpotRef[]): number;
  /** The lure's cry at a point (placeholder audio until P15's voice lines). */
  cry(sim: CreatureSim, x: number, y: number, z: number): void;
  /** She opened a spot: tells the world (an event, the spot's sound). */
  searched(sim: CreatureSim, spot: HideSpotRef, found: boolean): void;
  /** The catch: the scream, then the player dies (the death sequence placeholder). */
  catchPlayer(sim: CreatureSim): void;
  /**
   * A blow that wounds (GDD §7.7, the Pishach): the first wounds the player, a second while
   * wounded is a catch. Returns what it did (`none`: the player is already dead).
   */
  hitPlayer(sim: CreatureSim): 'wounded' | 'killed' | 'none';
  /** Gone from the world (dawn, retreat done). */
  despawn(sim: CreatureSim, reason: 'dawn' | 'repelled' | 'withdrawn'): void;
  /** Wards in force against this creature's kind (salt lines, diyas' circles). */
  warded(sim: CreatureSim, x: number, z: number): boolean;
  /** Holds the creature where it stands for `seconds` (the focus beam on a Pishach). */
  stun(sim: CreatureSim, seconds: number, by: StunCause): void;
};
