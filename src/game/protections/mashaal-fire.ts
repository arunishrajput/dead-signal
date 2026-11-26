/** A mashaal's fire (P17.2): lit or not, and its burn left, s. */
export type MashaalFire = { lit: boolean; leftS: number };

export function createMashaalFire(): MashaalFire {
  return { lit: false, leftS: 0 };
}

/** Lights it with `burnS` to burn (relighting a lit one does nothing). */
export function lightMashaal(f: MashaalFire, burnS: number): boolean {
  if (f.lit) return false;
  f.lit = true;
  f.leftS = burnS;
  return true;
}

/** Burns `dtS`; true the moment it burns out. */
export function burnMashaal(f: MashaalFire, dtS: number): boolean {
  if (!f.lit) return false;
  f.leftS = Math.max(0, f.leftS - dtS);
  if (f.leftS > 0) return false;
  f.lit = false;
  return true;
}

/** The flame's size and light, 0–1: full, then shrinking over the last `lowS`. */
export function mashaalLevel(f: MashaalFire, lowS: number): number {
  if (!f.lit) return 0;
  return f.leftS >= lowS ? 1 : 0.35 + 0.65 * (f.leftS / lowS);
}
