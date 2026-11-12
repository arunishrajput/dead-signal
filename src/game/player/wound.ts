import type { WoundTuning } from '@content/tuning/wound';
import type { Scheduler } from '@engine/core/scheduler';
import type { GameEventBus } from '@game/events';
import type { PlayerFx } from './player-fx';

/**
 * A wound (P14.2b, GDD §7.7): a Pishach's first blow. It lasts `durationS` (sim time), slows the
 * player (`PlayerFx.speedScale`), their stamina (`regenScale`) and shows on screen (`wound01`);
 * the creature runtime asks `wounded` to make a second blow a kill. GameRoot's, not saved (a load
 * starts unhurt).
 */
export type Wound = {
  readonly wounded: boolean;
  /** Seconds of the wound left (0: none). */
  readonly leftS: number;
  wound(by: string): void;
  heal(): void;
  /** Advances the wound by `dtS` sim seconds; it heals at 0. */
  step(dtS: number): void;
};

export function createWound(fx: PlayerFx, events: GameEventBus, t: WoundTuning): Wound {
  let leftS = 0;
  const apply = (): void => {
    const on = leftS > 0;
    fx.speedScale = on ? t.limpScale : 1;
    fx.regenScale = on ? t.regenScale : 1;
    // The look eases out over the wound's last tenth.
    fx.wound01 = on ? Math.min(1, leftS / (t.durationS * 0.1)) : 0;
  };
  return {
    get wounded() {
      return leftS > 0;
    },
    get leftS() {
      return leftS;
    },
    wound(by) {
      leftS = t.durationS;
      apply();
      events.emit('player:wounded', { by, seconds: t.durationS });
    },
    heal() {
      if (leftS === 0) return;
      leftS = 0;
      apply();
      events.emit('player:healed', {});
    },
    step(dtS) {
      if (leftS === 0) return;
      leftS = Math.max(0, leftS - dtS);
      if (leftS === 0) {
        apply();
        events.emit('player:healed', {});
      } else {
        apply();
      }
    },
  };
}

/** Counts the wound down (update phase: it stops while paused). */
export function registerWound(scheduler: Scheduler, wound: Wound): () => void {
  return scheduler.register({
    id: 'player.wound',
    phase: 'update',
    enabled: true,
    tickHz: 10,
    update: (_ctx, dt) => wound.step(dt),
  });
}
