/**
 * The endings (P15.9, GDD §5): which final-riddle outcome reaches which, and each one's sequence.
 * The true ending (C) has the post-credits sting. Their cards are `en.story.endings`.
 */
export const ENDING_IDS = ['a', 'b', 'c', 'secret'] as const;
export type EndingId = (typeof ENDING_IDS)[number];

export type EndingDef = {
  readonly outcome: string;
  /** The Epilogue's sequence (at the night's dawn). */
  readonly sequence: string;
  readonly postCredits: boolean;
  /**
   * P17.5: played at once after the final answer, before the ending is reached: A's tower reading
   * on until he breaks its throat, B's microphone offered, C's mother giving herself, the secret's
   * whole horror. The ending is reached when `reachOn` is set (else when the prelude ends).
   */
  readonly prelude?: string;
  readonly reachOn?: string;
  /** False: no dawn and no Epilogue; the ending's card follows the prelude (the secret). */
  readonly epilogue: boolean;
};

export const ENDINGS: Readonly<Record<EndingId, EndingDef>> = {
  a: {
    outcome: 'meri',
    sequence: 'sequence:ending.a',
    postCredits: false,
    prelude: 'sequence:ending.a-prelude',
    reachOn: 'flag:ending.a-sabotaged',
    epilogue: true,
  },
  b: {
    outcome: 'uski',
    sequence: 'sequence:ending.b',
    postCredits: false,
    prelude: 'sequence:ending.b-prelude',
    reachOn: 'flag:ending.b-read',
    epilogue: true,
  },
  c: {
    outcome: 'third',
    sequence: 'sequence:ending.c',
    postCredits: true,
    prelude: 'sequence:ending.c-prelude',
    epilogue: true,
  },
  secret: {
    outcome: 'haan',
    sequence: 'sequence:ending.secret',
    postCredits: false,
    prelude: 'sequence:ending.secret',
    epilogue: false,
  },
};

/** The ending a final-riddle outcome reaches, or null (emptiness: death, no ending). */
export function endingFor(outcome: string): EndingId | null {
  for (const id of ENDING_IDS) if (ENDINGS[id].outcome === outcome) return id;
  return null;
}

export function isEndingId(s: unknown): s is EndingId {
  return typeof s === 'string' && (ENDING_IDS as readonly string[]).includes(s);
}
