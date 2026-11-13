/**
 * A Pishach's voice (P14.4): which recorded sound it makes and when, read from its body pose each
 * frame. Pure (the body turns requests into `sound:requested`):
 *
 * - the **screech** as an action turns to `scream` (the alpha drawing the light), heard far;
 * - a **snarl** as it lunges (`reach`), and now and then while it watches the player within
 *   `snarlWithinM` (its look target), every `snarlEveryS` drawn afresh; none while frozen;
 * - the **hit** when its blow lands (the body calls `hit()` on its wound or kill event).
 */
import type { PishachSoundTuning } from '@content/creatures/pishach';
import type { CreatureAction, CreatureBodyPose } from '../body/body-pose';

export type VoiceFalloff = 'voice' | 'far';
export type VoiceEmit = (asset: string, gain: number, falloff: VoiceFalloff) => void;

export type PishachVoice = {
  update(pose: CreatureBodyPose, nowS: number, emit: VoiceEmit): void;
  /** Its blow landed. */
  hit(emit: VoiceEmit): void;
};

function pick(list: readonly string[], rand: () => number): string | null {
  if (list.length === 0) return null;
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))] ?? null;
}

/** `frozenFrom`: the wrongness at which it's frozen in the beam (silent but for the screech). */
export function createPishachVoice(
  t: PishachSoundTuning,
  rand: () => number,
  frozenFrom: number,
): PishachVoice {
  let last: CreatureAction = 'none';
  let nextSnarlS = Number.NaN;
  const span = (): number => t.snarlEveryS.min + (t.snarlEveryS.max - t.snarlEveryS.min) * rand();
  const snarl = (emit: VoiceEmit, nowS: number): void => {
    const asset = pick(t.snarls, rand);
    if (asset) emit(asset, t.gain.snarl, 'voice');
    nextSnarlS = nowS + span();
  };
  return {
    update(pose, nowS, emit) {
      if (!pose.visible) {
        last = 'none';
        return;
      }
      // The first snarl comes a random while in: members spawned together don't chorus.
      if (Number.isNaN(nextSnarlS)) nextSnarlS = nowS + span() * rand();
      const action = pose.action;
      if (action !== last) {
        if (action === 'scream') {
          const asset = pick(t.screech, rand);
          if (asset) emit(asset, t.gain.screech, 'far');
        } else if (action === 'reach') {
          snarl(emit, nowS);
        }
        last = action;
      }
      const look = pose.lookAt;
      if (action !== 'none' || !look || pose.wrongness >= frozenFrom || nowS < nextSnarlS) return;
      if (Math.hypot(look.x - pose.x, look.z - pose.z) <= t.snarlWithinM) snarl(emit, nowS);
    },
    hit(emit) {
      const asset = pick(t.hit, rand);
      if (asset) emit(asset, t.gain.hit, 'voice');
    },
  };
}
