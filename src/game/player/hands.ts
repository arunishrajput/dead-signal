/**
 * What the player's hands are doing (P11.7): owned by the radio item's system, read by the
 * player's intent (a raised radio's Q/E tune it, so they don't lean). Hot, mutable.
 */
export type Hands = { radioRaised: boolean };

export function createHands(): Hands {
  return { radioRaised: false };
}
