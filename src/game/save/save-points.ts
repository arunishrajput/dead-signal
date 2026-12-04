import { DEEP_STHAAN_SPOT } from '@content/pois/deep-sthaan';
import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import { AUTOSAVE_SLOT, SAVE_TUNING } from '@content/tuning/save';
import { formatHhmm, minuteOfDay } from '@engine/core/clock';
import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import type { SaveManager, SaveResult, SaveSummary } from '@engine/save/manager';
import { captureNextFrame } from '@engine/save/thumbnail';
import type { SaveMeta } from '@engine/save/types';
import type { GameTime } from '@game/atmosphere/time';
import type { GameEventBus } from '@game/events';
import type { FlowStore } from '@game/stores/flow.store';
import type { OverlayStore } from '@game/stores/overlay.store';
import { openOverlay } from '@game/stores/overlay.store';
import type { WorldDeltasStore } from '@game/stores/world-deltas.store';

/**
 * Saving in play (P12.4, GDD §7.11): the Deep Sthaan shrines (light the diya, choose a slot) and
 * the autosave (a chapter's start, P15.4; after a broadcast).
 */

/** What the UI (the shrine's slot list) may call while a game is mounted (`play.ports.saves`). */
export type SavePort = {
  /** Saves now to `slot`: a thumbnail of the next drawn frame, the game's meta. */
  save(slot: SaveSlotId): Promise<SaveResult>;
  list(): Promise<readonly SaveSummary[]>;
};

/** The slot list's words for a save (SaveMeta): plain values, read back by `SlotList`. */
export type GameSaveMeta = {
  /** 0: the Prologue; n: Night n (P15's chapters replace it). */
  readonly chapter: number;
  /** The game time, `HH:MM`. */
  readonly time: string;
  /** Where (the place the player stood by, as the map names it), or ''. */
  readonly place: string;
};

const saveLog = log.logger('save');

/** The save's meta from the game's state. Pure. */
export function saveMeta(minutes: number, night: number, here: string | null): GameSaveMeta {
  const name = here ? (en.map.places[here]?.name ?? '') : '';
  return {
    chapter: Math.max(0, night),
    time: formatHhmm(minuteOfDay(minutes)),
    place: name ? name.charAt(0).toUpperCase() + name.slice(1) : '',
  };
}

export type SavePortDeps = {
  readonly manager: SaveManager;
  readonly scheduler: Scheduler;
  readonly canvas: () => HTMLCanvasElement | null;
  readonly time: GameTime;
  /**
   * The place the player stands by now (a POI id) or null: worked out at save time, not read from
   * the map's published view (4 Hz, and paused with the world).
   */
  readonly here: () => string | null;
  readonly flow: FlowStore;
  readonly events: GameEventBus;
};

export function createSavePort(deps: SavePortDeps): SavePort & {
  /** The autosave: saves to `auto` and says so (`game:saved { auto: true }`). */
  autosave(): Promise<SaveResult>;
} {
  const { manager, time, flow, events } = deps;
  const write = async (slot: SaveSlotId, auto: boolean): Promise<SaveResult> => {
    const thumbnail = await captureNextFrame(deps.scheduler, deps.canvas, SAVE_TUNING.thumbnail);
    const meta: SaveMeta = saveMeta(time.clock.minutes, time.night, deps.here());
    const result = await manager.save(slot, { meta, thumbnail });
    if (result.ok) {
      flow.getState().send({ type: 'saved', slot });
      events.emit('game:saved', { slot, auto });
    }
    return result;
  };
  return {
    save: (slot) => write(slot, false),
    autosave: () => write(AUTOSAVE_SLOT, true),
    // After any quarantine still being written, so a slot just set aside isn't listed.
    list: async () => {
      await manager.idle();
      return manager.list();
    },
  };
}

export type SavePointsDeps = {
  readonly events: GameEventBus;
  readonly overlay: OverlayStore;
  readonly deltas: WorldDeltasStore;
  readonly flow: FlowStore;
  readonly autosave: () => Promise<SaveResult>;
  /** A scene is running (a sequence): an autosave waits for it (P18.6). */
  readonly busy?: () => boolean;
  /** Overrides `SAVE_TUNING.autosave` (tests). */
  readonly timing?: {
    readonly settleMs: number;
    readonly pollMs: number;
    readonly giveUpMs: number;
  };
};

/**
 * Listens for a shrine's diya (`interactable:used` with the `deep-sthaan` tag): the first time,
 * it's lit (`shrine:lit`); every time, the shrine's slot list opens over a paused world. Autosaves
 * at a chapter's start (not a new game's first) and after a broadcast while playing. Returns the remover.
 */
export function registerSavePoints(deps: SavePointsDeps): () => void {
  const { events, overlay, deltas, flow } = deps;
  const timing = deps.timing ?? SAVE_TUNING.autosave;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const save = (why: string): void => {
    void deps.autosave().then((r) => {
      if (r.ok) saveLog.info(`autosaved (${why})`);
    });
  };
  // After the moment settles and no scene runs (a pause waits too; a death or the title drops it).
  const autosave = (why: string): void => {
    if (flow.getState().state !== 'playing') return;
    const busy = deps.busy ?? (() => false);
    if (timing.settleMs <= 0 && !busy()) {
      save(why);
      return;
    }
    let waitedMs = 0;
    const attempt = (): void => {
      const state = flow.getState().state;
      if (state !== 'playing' && state !== 'paused') return;
      if (busy() && waitedMs < timing.giveUpMs) {
        waitedMs += timing.pollMs;
        later(attempt, timing.pollMs);
        return;
      }
      save(why);
    };
    waitedMs = timing.settleMs;
    later(attempt, timing.settleMs);
  };
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };
  const offs = [
    events.on('interactable:used', (e) => {
      if (e.tag !== DEEP_STHAAN_SPOT) return;
      const poi = e.id.slice(0, e.id.indexOf('/'));
      if (!deltas.getState().lit.includes(poi)) events.emit('shrine:lit', { poi, pos: e.pos });
      openOverlay(overlay, 'shrine', poi);
    }),
    // A chapter's start (P15.4; not a new game's first): its dawn, or a skip. Not the Epilogue:
    // the save before the final choice is kept, to reload to it (GDD §5).
    events.on('chapter:started', (e) => {
      if (!e.first && e.id !== 'epilogue') autosave(`chapter ${e.id}`);
    }),
    events.on('broadcast:ended', () => autosave('broadcast')),
  ];
  return () => {
    for (const off of offs) off();
    for (const id of timers) clearTimeout(id);
    timers.clear();
  };
}
