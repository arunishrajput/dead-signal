/**
 * Whose catch lets the player go (screams, then withdraws instead of killing): the Chudail once
 * Kamini is pacified (P17.1, GDD §8.1), and her first catch on Night 1 (P18.7, the owner: hiding
 * is taught without a game over). `spareNight1` is the flag to set when that one is used.
 */
export function chudailSpares(
  kind: string,
  s: { readonly kaminiPacified: boolean; readonly chapter: string; readonly night1Spared: boolean },
): { readonly spare: boolean; readonly spareNight1: boolean } {
  if (kind !== 'chudail') return { spare: false, spareNight1: false };
  if (s.kaminiPacified) return { spare: true, spareNight1: false };
  if (s.chapter === 'n1' && !s.night1Spared) return { spare: true, spareNight1: true };
  return { spare: false, spareNight1: false };
}
