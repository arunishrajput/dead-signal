import type { HidingTuning } from '@content/tuning/hiding';
import type { HideSpotRef } from '@game/ai/creature';
import type { HideKind, PlayerHabits } from '@game/ai/habits';
import { recordHide } from '@game/ai/habits';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';

/** A hide spot as a built POI gives it (world position, its turn about +y; front = its +z). */
export type HideSpotInput = {
  readonly id: string;
  readonly kind: HideKind;
  readonly position: readonly [number, number, number];
  readonly yawDeg: number;
};

/**
 * What hiding does to the player's view and breath (P14.7), hot data written by `step`: the
 * camera rig places the eye here (inside an almirah, under a charpai, crouched behind a tank),
 * the screen darkens by `shade`, creatures see a peeking player up close (`exposed`) and hear
 * one who breathes.
 */
export type HiddenView = {
  active: boolean;
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  /** Where the hidden view faces (yaw 0 faces −z, positive turns left). */
  yawRad: number;
  /** Peeking: −1 left … 1 right, eased. */
  peek: number;
  /** Seen close up while peeking. */
  exposed: boolean;
  /** How dark it is in the spot now, 0–1 (opens while peeking). */
  shade: number;
  /** Breath held (Space) and for how long; recovering after a gasp. */
  holding: boolean;
  heldS: number;
  recoverS: number;
};

/** What the player does while hidden (the hidden system reads the bindings). */
export type HiddenInput = {
  /** −1 peek left (Q), 1 right (E), 0 none. */
  readonly peek: number;
  readonly holdBreath: boolean;
};

/**
 * The world's hide spots (GDD §7.5) and the player's hiding in them (P13.7; P14.7 the full
 * hiding). Built POIs add their spots (`WorldBuildings`); each becomes a `hide` interactable (hold
 * `interact` 0.6 s to get in, press to get out). Hidden, the player is held at the spot's front,
 * creatures can't see them (`PlayerView.hidden`) unless peeking close by, a search that opens the
 * spot finds them, and their breathing can give them away (`step`: pulses of `noise:emitted`; held
 * breath is silent for 8 s, then a gasp). Creatures ask `near` for the spots to search.
 */
export type HideSpots = {
  addPoi(poi: string, spots: readonly HideSpotInput[]): void;
  removePoi(poi: string): void;
  /** Spots within `radiusM` of (x, z), nearest first, into `out`; returns how many. */
  near(x: number, z: number, radiusM: number, out: HideSpotRef[]): number;
  get(id: string): HideSpotRef | undefined;
  /** The spot the player is in (null: not hiding). */
  readonly hidden: HideSpotRef | null;
  /** Gets the player into spot `id` (the interaction, or debug); false if unknown or already hidden. */
  enter(id: string): boolean;
  /** Out again (`pulled`: a creature pulled them out). */
  leave(pulled?: boolean): void;
  list(): HideSpotRef[];
  /** The hidden view (inactive when not hiding). */
  readonly view: HiddenView;
  /** While hidden, each frame: peeking, breath, breathing heard (sim time). */
  step(dtS: number, input: HiddenInput): void;
  dispose(): void;
};

export type HideSpotsDeps = {
  readonly registry: InteractableRegistry;
  readonly events: GameEventBus;
  readonly habits: PlayerHabits;
  readonly tuning: HidingTuning;
  /** Puts the player at (x, y, z) facing `yawDeg` (Player's teleport). */
  readonly place: (x: number, y: number, z: number, yawDeg: number) => void;
  /** The heart's rate (a racing heart breathes louder), BPM. */
  readonly bpm?: () => number;
};

const DEG = Math.PI / 180;

export function createHideSpots(deps: HideSpotsDeps): HideSpots {
  const { registry, events, habits, tuning } = deps;
  const spots = new Map<string, HideSpotRef>();
  const byPoi = new Map<string, { ids: string[]; removers: (() => void)[] }>();
  let hidden: HideSpotRef | null = null;
  const scratch: { s: HideSpotRef; d: number }[] = [];
  const view: HiddenView = {
    active: false,
    eyeX: 0,
    eyeY: 0,
    eyeZ: 0,
    yawRad: 0,
    peek: 0,
    exposed: false,
    shade: 0,
    holding: false,
    heldS: 0,
    recoverS: 0,
  };
  let breathInS = 0;

  const enter = (id: string): boolean => {
    const s = spots.get(id);
    if (!s || hidden) return false;
    hidden = s;
    // Stands at the spot's front facing it (so "Leave" is in focus); held until they leave.
    const inward = Math.atan2(-(s.x - s.frontX), -(s.z - s.frontZ));
    deps.place(s.frontX, s.y, s.frontZ, inward / DEG);
    // The view: inside or under it looking out, or crouched behind it looking at the cover.
    const v = tuning.view[s.kind];
    const dx = s.x - s.frontX;
    const dz = s.z - s.frontZ;
    const d = Math.max(1e-6, Math.hypot(dx, dz));
    view.active = true;
    view.eyeX = s.frontX + (dx / d) * v.inM;
    view.eyeZ = s.frontZ + (dz / d) * v.inM;
    view.eyeY = s.y + v.eyeM;
    view.yawRad = v.out
      ? Math.atan2(Math.sin(inward + Math.PI), Math.cos(inward + Math.PI))
      : inward;
    view.peek = 0;
    view.exposed = false;
    view.shade = v.shade;
    view.holding = false;
    view.heldS = 0;
    view.recoverS = 0;
    breathInS = 0;
    recordHide(habits, s.kind);
    events.emit('hide:entered', { spotId: s.id, kind: s.kind, pos: { x: s.x, y: s.y, z: s.z } });
    return true;
  };
  const step = (dtS: number, input: HiddenInput): void => {
    if (!hidden) return;
    const b = tuning.breath;
    const p = tuning.peek;
    // Peeking: eased toward the side held; the dark opens, and close creatures can see.
    view.peek += (input.peek - view.peek) * Math.min(1, dtS / p.blendS);
    const opened = Math.abs(view.peek);
    view.exposed = opened > 0.5;
    const base = tuning.view[hidden.kind].shade;
    view.shade = base + (base * p.shade - base) * opened;
    // Breath: held up to `holdS`, then a gasp; not again until recovered.
    view.recoverS = Math.max(0, view.recoverS - dtS);
    const wantHold = input.holdBreath && view.recoverS === 0;
    if (wantHold !== view.holding) {
      view.holding = wantHold;
      if (!wantHold) view.heldS = 0;
      events.emit('hide:breath', { holding: wantHold, gasped: false });
    }
    if (view.holding) {
      view.heldS += dtS;
      if (view.heldS >= b.holdS) {
        view.holding = false;
        view.heldS = 0;
        view.recoverS = b.recoverS;
        events.emit('noise:emitted', {
          pos: { x: hidden.frontX, y: hidden.y + 1, z: hidden.frontZ },
          radius: b.gaspM,
          source: 'player',
        });
        events.emit('hide:breath', { holding: false, gasped: true });
      }
      return;
    }
    // Breathing, heard close by in pulses (louder with a racing heart).
    breathInS -= dtS;
    if (breathInS > 0) return;
    breathInS = 1 / b.pulseHz;
    const fast = (deps.bpm?.() ?? 0) >= b.fastBpm;
    events.emit('noise:emitted', {
      pos: { x: hidden.frontX, y: hidden.y + 1, z: hidden.frontZ },
      radius: fast ? b.breathFastM : b.breathM,
      source: 'player',
    });
  };
  const leave = (pulled = false): void => {
    if (!hidden) return;
    const id = hidden.id;
    hidden = null;
    view.active = false;
    view.exposed = false;
    view.holding = false;
    view.peek = 0;
    view.shade = 0;
    events.emit('hide:left', { spotId: id, pulled });
  };

  return {
    addPoi(poi, input) {
      if (byPoi.has(poi)) return;
      const entry = { ids: [] as string[], removers: [] as (() => void)[] };
      for (const h of input) {
        const [x, y, z] = h.position;
        const yaw = h.yawDeg * DEG;
        const s: HideSpotRef = {
          id: h.id,
          kind: h.kind,
          x,
          y,
          z,
          frontX: x + Math.sin(yaw) * tuning.frontM[h.kind],
          frontZ: z + Math.cos(yaw) * tuning.frontM[h.kind],
        };
        spots.set(s.id, s);
        entry.ids.push(s.id);
        entry.removers.push(
          registry.add({
            id: s.id,
            kind: 'hide',
            point: { x, y: y + tuning.pointM[s.kind], z },
            verb: () => (hidden?.id === s.id ? 'leave' : 'hide'),
            holdS: () => (hidden ? 0 : tuning.enterS),
            available: () => hidden === null || hidden.id === s.id,
            hint: null,
            interact: () => {
              if (hidden?.id === s.id) leave();
              else enter(s.id);
            },
          }),
        );
      }
      byPoi.set(poi, entry);
    },
    removePoi(poi) {
      const entry = byPoi.get(poi);
      if (!entry) return;
      for (const remove of entry.removers) remove();
      for (const id of entry.ids) {
        if (hidden?.id === id) leave();
        spots.delete(id);
      }
      byPoi.delete(poi);
    },
    near(x, z, radiusM, out) {
      scratch.length = 0;
      for (const s of spots.values()) {
        const d = Math.hypot(s.x - x, s.z - z);
        if (d <= radiusM) scratch.push({ s, d });
      }
      scratch.sort((a, b) => a.d - b.d);
      out.length = scratch.length;
      for (let i = 0; i < scratch.length; i++) out[i] = (scratch[i] as { s: HideSpotRef }).s;
      return scratch.length;
    },
    get: (id) => spots.get(id),
    get hidden() {
      return hidden;
    },
    enter,
    leave,
    list: () => [...spots.values()],
    view,
    step,
    dispose() {
      for (const poi of [...byPoi.keys()]) this.removePoi(poi);
    },
  };
}
