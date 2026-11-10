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
 * The world's hide spots (GDD §7.5) and the player's hiding in them (P13.7's part; P14.7 adds the
 * peek camera and held breath). Built POIs add their spots (`WorldBuildings`); each becomes a
 * `hide` interactable (hold `interact` 0.6 s to get in, press to get out). Hidden, the player is
 * frozen in front of the spot (`frozen`), creatures can't see them (`PlayerView.hidden`), and a
 * search that opens the spot finds them. Creatures ask `near` for the spots to search.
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
  dispose(): void;
};

export type HideSpotsDeps = {
  readonly registry: InteractableRegistry;
  readonly events: GameEventBus;
  readonly habits: PlayerHabits;
  readonly tuning: HidingTuning;
  /** Puts the player at (x, y, z) facing `yawDeg` (Player's teleport). */
  readonly place: (x: number, y: number, z: number, yawDeg: number) => void;
};

const DEG = Math.PI / 180;

export function createHideSpots(deps: HideSpotsDeps): HideSpots {
  const { registry, events, habits, tuning } = deps;
  const spots = new Map<string, HideSpotRef>();
  const byPoi = new Map<string, { ids: string[]; removers: (() => void)[] }>();
  let hidden: HideSpotRef | null = null;
  const scratch: { s: HideSpotRef; d: number }[] = [];

  const enter = (id: string): boolean => {
    const s = spots.get(id);
    if (!s || hidden) return false;
    hidden = s;
    // Stands at the spot's front facing it (so "Leave" is in focus); frozen until they leave.
    const yawDeg = Math.atan2(-(s.x - s.frontX), -(s.z - s.frontZ)) / DEG;
    deps.place(s.frontX, s.y, s.frontZ, yawDeg);
    recordHide(habits, s.kind);
    events.emit('hide:entered', { spotId: s.id, kind: s.kind, pos: { x: s.x, y: s.y, z: s.z } });
    return true;
  };
  const leave = (pulled = false): void => {
    if (!hidden) return;
    const id = hidden.id;
    hidden = null;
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
          frontX: x + Math.sin(yaw) * tuning.frontM,
          frontZ: z + Math.cos(yaw) * tuning.frontM,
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
    dispose() {
      for (const poi of [...byPoi.keys()]) this.removePoi(poi);
    },
  };
}
