/**
 * The voice budget (ARCHITECTURE §16: at most 32 voices, priority stealing). Pure ranking, no Web
 * Audio: the engine keeps one entry per playing voice here and asks where a new one goes.
 *
 * Rank, lowest first (the first to be stolen): priority, then audibility (how loud it reaches the
 * listener now), then age (the older of two equals goes first: a new footstep matters more than the
 * tail of the last one).
 */

/** What the pool ranks a voice by. Mutable: the spatial system updates `audibility` as it moves. */
export type PooledVoice = {
  /** Higher survives (content: voice lines over footsteps over ambience one-shots). */
  readonly priority: number;
  /** 0–1: the voice's gain at the listener (distance and occlusion included). */
  audibility: number;
  /** When it started, seconds on any clock shared by the voices. */
  readonly startedS: number;
};

/** Negative when `a` ranks below `b` (so `a` would be stolen first). */
export function compareRank(a: PooledVoice, b: PooledVoice): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.audibility !== b.audibility) return a.audibility - b.audibility;
  return a.startedS - b.startedS;
}

/**
 * True when a new voice ranked `claim` may take the place of `victim`: a higher priority, or the
 * same priority and at least as audible (so a stream of equal sounds keeps the newest).
 */
export function outranks(claim: PooledVoice, victim: PooledVoice): boolean {
  if (claim.priority !== victim.priority) return claim.priority > victim.priority;
  return claim.audibility >= victim.audibility;
}

export type VoicePool<V extends PooledVoice> = {
  readonly capacity: number;
  /** Voices playing now. */
  readonly size: number;
  /**
   * Admits `voice`: into a free slot, or in place of the lowest-ranked voice when it outranks it.
   * Returns the voice it displaced (the caller stops it), `null` when a slot was free, or `voice`
   * itself when it was refused (every playing voice outranks it).
   */
  admit(voice: V): V | null;
  /** Takes a voice out (it ended or was stopped). Unknown voices are ignored. */
  remove(voice: V): void;
  /** Every voice playing now, in no particular order (don't keep the array). */
  readonly voices: readonly V[];
};

export function createVoicePool<V extends PooledVoice>(capacity: number): VoicePool<V> {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error(`voice pool capacity must be a positive integer, got ${capacity}`);
  }
  const voices: V[] = [];
  return {
    capacity,
    get size() {
      return voices.length;
    },
    voices,
    admit: (voice) => {
      if (voices.length < capacity) {
        voices.push(voice);
        return null;
      }
      let lowest = 0;
      for (let i = 1; i < voices.length; i++) {
        const candidate = voices[i];
        const current = voices[lowest];
        if (candidate && current && compareRank(candidate, current) < 0) lowest = i;
      }
      const victim = voices[lowest];
      if (!victim || !outranks(voice, victim)) return voice;
      voices[lowest] = voice;
      return victim;
    },
    remove: (voice) => {
      const i = voices.indexOf(voice);
      if (i < 0) return;
      // Order doesn't matter: swap with the last and pop (no shifting, no allocation).
      const last = voices.pop();
      if (last !== undefined && i < voices.length) voices[i] = last;
    },
  };
}
