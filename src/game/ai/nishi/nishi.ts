import type { NishiTuning, NishiVoice } from '@content/tuning/nishi';

/**
 * The Nishi's core (P14.5, GDD §7.9), pure: a call sequence (two calls, or three in a story
 * moment), each from behind or to the side, and the rule: for `windowS` after each call, turning
 * the view within `lookDeg` of the call or closing on it by `approachM` and the Nishi takes the
 * player; covering the ears breaks the call. Allocation-free per step.
 */

/** The player as the Nishi sees them: feet and facing (yaw 0 faces −z, positive turns left). */
export type NishiViewer = { readonly x: number; readonly z: number; readonly yawRad: number };

export type NishiCall = {
  x: number;
  z: number;
  atS: number;
  /** The player's distance to it when it called. */
  distM: number;
};

export type NishiPhase = 'idle' | 'calling' | 'taken' | 'gone';

export type NishiState = {
  phase: NishiPhase;
  voice: NishiVoice;
  /** Calls made so far (≤ 3), oldest first. */
  readonly calls: NishiCall[];
  /** How many calls this sequence makes (2, or 3 in a story moment). */
  callsWanted: number;
  /** The next call's time (Infinity: none due). */
  nextAtS: number;
  /** Which call took the player (its index), when taken. */
  takenBy: number;
  /** Why it ended: survived (the windows ran out), broken (the ears), taken. */
  ended: 'survived' | 'broken' | 'taken' | null;
};

export function createNishiState(): NishiState {
  return {
    phase: 'idle',
    voice: 'sharda',
    calls: [],
    callsWanted: 2,
    nextAtS: Number.POSITIVE_INFINITY,
    takenBy: -1,
    ended: null,
  };
}

const DEG = Math.PI / 180;
const between = (r: readonly [number, number], u: number): number => r[0] + (r[1] - r[0]) * u;

/** The angle between the viewer's facing and the direction to (x, z), radians (0…π). */
export function offFacing(v: NishiViewer, x: number, z: number): number {
  const want = Math.atan2(-(x - v.x), -(z - v.z));
  return Math.abs(Math.atan2(Math.sin(want - v.yawRad), Math.cos(want - v.yawRad)));
}

/** Does the viewer break the rule for `call` (looking toward it, or having closed on it)? */
export function breaksRule(v: NishiViewer, call: NishiCall, t: NishiTuning): boolean {
  if (offFacing(v, call.x, call.z) <= t.lookDeg * DEG) return true;
  const d = Math.hypot(call.x - v.x, call.z - v.z);
  return call.distM - d >= t.approachM;
}

/** Writes a call's place: `distM` off, `offDeg` round from the viewer's facing (behind or side). */
function placeCall(
  v: NishiViewer,
  distRange: readonly [number, number],
  t: NishiTuning,
  rand: () => number,
  out: NishiCall,
  nowS: number,
): void {
  const off = between(t.offDeg, rand()) * DEG;
  const bearing = v.yawRad + off;
  const d = between(distRange, rand());
  out.x = v.x - Math.sin(bearing) * d;
  out.z = v.z - Math.cos(bearing) * d;
  out.atS = nowS;
  out.distM = d;
}

/** Begins a sequence: the first call now. False if one is already under way. */
export function startNishi(
  s: NishiState,
  v: NishiViewer,
  voice: NishiVoice,
  t: NishiTuning,
  rand: () => number,
  nowS: number,
  third = false,
): boolean {
  if (s.phase === 'calling' || s.phase === 'taken') return false;
  s.phase = 'calling';
  s.voice = voice;
  s.callsWanted = third ? 3 : 2;
  s.takenBy = -1;
  s.ended = null;
  s.calls.length = 0;
  const call: NishiCall = { x: 0, z: 0, atS: nowS, distM: 0 };
  placeCall(v, t.firstM, t, rand, call, nowS);
  s.calls.push(call);
  s.nextAtS = nowS + between(t.gapS, rand());
  return true;
}

/** What a step did. */
export type NishiEvent = 'none' | 'called' | 'taken' | 'survived' | 'broken';

/**
 * One step: covered ears in an open window break the call; a broken rule in any open window
 * takes the player; the next call comes on time (closer); when the last window closes, the
 * player has survived.
 */
export function stepNishi(
  s: NishiState,
  v: NishiViewer,
  earsCovered: boolean,
  t: NishiTuning,
  rand: () => number,
  nowS: number,
): NishiEvent {
  if (s.phase !== 'calling') return 'none';
  let open = false;
  for (let i = 0; i < s.calls.length; i++) {
    const call = s.calls[i] as NishiCall;
    if (nowS - call.atS > t.windowS) continue;
    open = true;
    if (earsCovered) {
      s.phase = 'gone';
      s.ended = 'broken';
      s.nextAtS = Number.POSITIVE_INFINITY;
      return 'broken';
    }
    if (breaksRule(v, call, t)) {
      s.phase = 'taken';
      s.ended = 'taken';
      s.takenBy = i;
      s.nextAtS = Number.POSITIVE_INFINITY;
      return 'taken';
    }
  }
  if (nowS >= s.nextAtS && s.calls.length < s.callsWanted) {
    const call: NishiCall = { x: 0, z: 0, atS: nowS, distM: 0 };
    placeCall(v, t.laterM, t, rand, call, nowS);
    s.calls.push(call);
    s.nextAtS =
      s.calls.length < s.callsWanted ? nowS + between(t.gapS, rand()) : Number.POSITIVE_INFINITY;
    return 'called';
  }
  if (!open && s.calls.length >= s.callsWanted) {
    s.phase = 'gone';
    s.ended = 'survived';
    return 'survived';
  }
  return 'none';
}
