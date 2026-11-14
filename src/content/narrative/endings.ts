/**
 * The endings (P15.9, GDD §5): which final-riddle outcome reaches which, and each one's sequence.
 * The true ending (C) has the post-credits sting. Their cards are `en.story.endings`.
 */
export const ENDING_IDS = ['a', 'b', 'c', 'secret'] as const;
export type EndingId = (typeof ENDING_IDS)[number];

export const ENDINGS: Readonly<
  Record<
    EndingId,
    { readonly outcome: string; readonly sequence: string; readonly postCredits: boolean }
  >
> = {
  a: { outcome: 'meri', sequence: 'sequence:ending.a', postCredits: false },
  b: { outcome: 'uski', sequence: 'sequence:ending.b', postCredits: false },
  c: { outcome: 'third', sequence: 'sequence:ending.c', postCredits: true },
  secret: { outcome: 'haan', sequence: 'sequence:ending.secret', postCredits: false },
};

/** The ending a final-riddle outcome reaches, or null (emptiness: death, no ending). */
export function endingFor(outcome: string): EndingId | null {
  for (const id of ENDING_IDS) if (ENDINGS[id].outcome === outcome) return id;
  return null;
}

export function isEndingId(s: unknown): s is EndingId {
  return typeof s === 'string' && (ENDING_IDS as readonly string[]).includes(s);
}
