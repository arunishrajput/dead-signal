import type { GENERATOR_TUNING } from '@content/tuning/generator';

type Tuning = typeof GENERATOR_TUNING;

/** The generator being cranked (P17.4): the cough's rhythm and the cranks that caught it. */
export type Cranking = {
  on: boolean;
  hits: number;
  /** When it last coughed, and coughs next, s. */
  coughAtS: number;
  nextCoughS: number;
  /** The cough already has its crank (one counts per cough). */
  answered: boolean;
  lastCrankS: number;
};

export function createCranking(): Cranking {
  return { on: false, hits: 0, coughAtS: -1e9, nextCoughS: 0, answered: true, lastCrankS: 0 };
}

/** The first crank: the flywheel turns; it coughs a beat later. */
export function startCranking(c: Cranking, nowS: number, t: Tuning): void {
  c.on = true;
  c.hits = 0;
  c.coughAtS = -1e9;
  c.nextCoughS = nowS + t.coughEveryS;
  c.answered = true;
  c.lastCrankS = nowS;
}

/** Advances it: `cough` when it coughs, `stopped` when left alone too long, else null. */
export function tickCranking(c: Cranking, nowS: number, t: Tuning): 'cough' | 'stopped' | null {
  if (!c.on) return null;
  if (nowS - c.lastCrankS > t.giveUpS) {
    c.on = false;
    return 'stopped';
  }
  if (nowS < c.nextCoughS) return null;
  c.coughAtS = c.nextCoughS;
  c.nextCoughS += t.coughEveryS;
  c.answered = false;
  return 'cough';
}

/** A crank: `hit` just after a cough, `caught` with enough in a row, `miss` otherwise. */
export function crank(c: Cranking, nowS: number, t: Tuning): 'hit' | 'miss' | 'caught' {
  c.lastCrankS = nowS;
  const since = nowS - c.coughAtS;
  if (!c.answered && since >= 0 && since <= t.windowS) {
    c.answered = true;
    c.hits += 1;
    if (c.hits >= t.hitsToCatch) {
      c.on = false;
      return 'caught';
    }
    return 'hit';
  }
  c.hits = 0;
  return 'miss';
}
