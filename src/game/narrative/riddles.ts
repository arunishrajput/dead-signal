import type { RiddleDef } from '@content/schemas/narrative.schema';

export type RiddleWord = RiddleDef['words'][number];

/** The riddle's word the dial is on (within `toleranceKhz`), or null (pure, P15.7). */
export function wordAt(def: RiddleDef, khz: number, toleranceKhz: number): RiddleWord | null {
  let best: RiddleWord | null = null;
  let off = Number.POSITIVE_INFINITY;
  for (const w of def.words) {
    const d = Math.abs(khz - w.khz);
    if (d < off) {
      off = d;
      best = w;
    }
  }
  return best && off <= toleranceKhz ? best : null;
}

/** Holding to speak a word (pure): how long it's been held, and whether it's spoken now. */
export function holdToSpeak(
  heldS: number,
  holding: boolean,
  dtS: number,
  needS: number,
): { readonly heldS: number; readonly spoken: boolean } {
  if (!holding) return { heldS: 0, spoken: false };
  const next = heldS + dtS;
  return { heldS: next, spoken: heldS < needS && next >= needS };
}

/** What the silence brings (GDD §5): the Third Call to one who carries every tale, else emptiness. */
export function silenceOutcome(tales: number, needed: number): 'third' | 'empty' {
  return tales >= needed ? 'third' : 'empty';
}

/** Is the player turned toward a point (within `withinDeg`; yaw 0 faces −z, + left)? */
export function facing(
  view: { readonly x: number; readonly z: number; readonly yawRad: number },
  p: { readonly x: number; readonly z: number },
  withinDeg: number,
): boolean {
  const dx = p.x - view.x;
  const dz = p.z - view.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) return true;
  const cos = (-Math.sin(view.yawRad) * dx - Math.cos(view.yawRad) * dz) / d;
  return cos >= Math.cos((withinDeg * Math.PI) / 180);
}
