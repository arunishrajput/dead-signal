import type { DeathSequenceDef } from '@content/tuning/death';
import { DEATH_SEQUENCES } from '@content/tuning/death';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { GameEventBus, Vec3 } from '@game/events';
import type { ScreenFx } from '@game/render/screen-fx';
import { deathPoseAt } from './death-sequence';
import type { PlayerFx } from './player-fx';
import type { PlayerPose } from './pose';

/**
 * Death and its sequence (P14.8, GDD §7.7): a catch (`creature:caught`) begins its killer's
 * sequence at once (she screams in your face); a death (`player:died`) begins one if none is
 * playing (the Nishi's, from the call's place; none for a fall or debug). The sequence drives the
 * camera (`PlayerFx.deathActive`, `deathPose`: the rig shows it, the player is held), the screen's
 * static and dark; when it's over and the player has died, `onDead` (the flow's `die`: the death
 * screen, whose Try again loads the last save). A spared catch (P17.1: Kamini pacified) plays the
 * sequence's first `RELEASE_SHARE` and eases back over `RECOVER_S`: a shove, a scream, released. Debug: `__DS__.death.{state(), freeze(t | null)}`,
 * `state().death`.
 */
/** A spared catch plays this share of its sequence, then lets go over `RECOVER_S` seconds. */
const RELEASE_SHARE = 0.55;
const RECOVER_S = 0.8;

export function registerDeathSequences(
  scheduler: Scheduler,
  deps: {
    readonly events: GameEventBus;
    readonly pose: PlayerPose;
    readonly fx: PlayerFx;
    readonly screen: () => ScreenFx | null;
    readonly onDead: () => void;
  },
): () => void {
  const { events, pose, fx } = deps;
  let def: DeathSequenceDef | null = null;
  let cause = '';
  let t = 0;
  let died = false;
  let sent = false;
  /** A spared catch (null: not one), and how far its recovery has come (0–1). */
  let spared: { recover: number } | null = null;
  let fromYaw = 0;
  let toward: number | null = null;
  let seed = 0;
  // Debug: holds a sequence at a moment (screenshots), or null.
  let frozenAt: number | null = null;

  const begin = (killer: string, from: Vec3 | null | undefined, spare = false): void => {
    const d = DEATH_SEQUENCES[killer];
    if (def || !d) return;
    def = d;
    spared = spare ? { recover: 0 } : null;
    cause = killer;
    t = 0;
    fromYaw = pose.yawRad;
    toward = from ? Math.atan2(-(from.x - pose.x), -(from.z - pose.z)) : null;
    seed = (pose.x * 13.1 + pose.z * 7.7) % 100;
    fx.deathActive = true;
    fx.panicS = 0;
    fx.jerkYawRad = 0;
    deathPoseAt(def, 0, fromYaw, 0, toward, seed, fx.deathPose);
  };
  const finish = (): void => {
    if (sent) return;
    sent = true;
    deps.onDead();
  };

  const removers = [
    events.on('creature:caught', (e) => begin(e.kind, e.pos, e.spared === true)),
    events.on('player:died', (e) => {
      died = true;
      begin(e.cause, e.from);
      if (!def) finish();
    }),
    scheduler.register({
      id: 'player.death',
      phase: 'update',
      order: 70,
      enabled: true,
      update: (_ctx, dt) => {
        if (!def) return;
        const releaseAt = def.durationS * RELEASE_SHARE;
        if (spared && !died && t >= releaseAt) {
          // Released: the static and the dark ease off, then the view is his again.
          spared.recover = Math.min(1, spared.recover + dt / RECOVER_S);
          const k = 1 - spared.recover;
          deps.screen()?.setStatic(fx.deathPose.dark * def.static * k);
          fx.deathShade01 = fx.deathPose.dark * def.vignette * k;
          if (spared.recover >= 1) {
            def = null;
            spared = null;
            fx.deathActive = false;
            fx.deathShade01 = 0;
            deps.screen()?.setStatic(0);
          }
          return;
        }
        t = frozenAt !== null ? Math.min(t + dt, frozenAt) : Math.min(def.durationS, t + dt);
        if (spared && !died) t = Math.min(t, releaseAt);
        deathPoseAt(def, t, fromYaw, 0, toward, seed, fx.deathPose);
        const screen = deps.screen();
        screen?.setStatic(fx.deathPose.dark * def.static);
        fx.deathShade01 = fx.deathPose.dark * def.vignette;
        if (died && t >= def.durationS && frozenAt === null) finish();
      },
    }),
    exposeDebug('death', {
      state: () => ({ active: def !== null, cause, t, died, sent }),
      /** Holds the next or current sequence at `t` seconds (null lets it run on). */
      freeze: (at: number | null) => {
        frozenAt = at;
      },
    }),
    exposeDebugState('death', () => ({
      active: def !== null,
      cause: def ? cause : null,
      t: Math.round(t * 100) / 100,
      died,
    })),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
