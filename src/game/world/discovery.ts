/** A place on the map: where it is and how far its pad reaches. */
export type MapPlace = {
  readonly id: string;
  readonly position: readonly [number, number];
  readonly padRadiusM?: number;
};

/**
 * Discovery (P11.8, GDD §11: the map gains annotations as places are found): the places within
 * reach of (x, z) not yet in `known` (reach: their pad's edge + `padMarginM`, at least
 * `discoverM`), and the known place the player stands near (`landmarkM`, nearest first) or null.
 * Pure.
 */
export function discover(
  places: readonly MapPlace[],
  x: number,
  z: number,
  known: readonly string[],
  t: { readonly discoverM: number; readonly padMarginM: number; readonly landmarkM: number },
): { readonly found: string[]; readonly here: string | null } {
  const found: string[] = [];
  let here: string | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const p of places) {
    const d = Math.hypot(p.position[0] - x, p.position[1] - z);
    const reach = Math.max(t.discoverM, (p.padRadiusM ?? 0) + t.padMarginM);
    const isKnown = known.includes(p.id);
    if (!isKnown && d <= reach) found.push(p.id);
    if ((isKnown || d <= reach) && d <= Math.max(t.landmarkM, p.padRadiusM ?? 0) && d < best) {
      best = d;
      here = p.id;
    }
  }
  return { found, here };
}
