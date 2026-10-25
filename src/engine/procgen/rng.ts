/**
 * Seeded randomness for procedural generation (ARCHITECTURE §10.3: generation is pure and
 * deterministic). sfc32 (Chris Doty-Humphrey's Small Fast Counting generator): 128-bit state, fast
 * in JS's 32-bit integer ops, passes PractRand to 2^60+ bytes. Never use `Math.random` for
 * anything that must reproduce: the same seed must build the same world in a worker and in a test.
 */

/** A 32-bit hash of strings and numbers (FNV-1a over the parts, then a murmur3 finalizer). */
export function hashSeed(...parts: readonly (string | number)[]): number {
  let h = 0x811c9dc5;
  const mix = (code: number): void => {
    h ^= code;
    h = Math.imul(h, 0x01000193);
  };
  for (const part of parts) {
    const s = typeof part === 'number' ? `#${part}` : part;
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
    mix(0x1f); // separator, so ('ab', 'c') ≠ ('a', 'bc')
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export type Rng = {
  /** Uniform in [0, 1). */
  next: () => number;
  /** Uniform in [min, max). */
  range: (min: number, max: number) => number;
  /** Integer in [min, maxExclusive). */
  int: (min: number, maxExclusive: number) => number;
  chance: (probability: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
  /** Standard normal (mean 0, sd 1), Box–Muller. */
  normal: () => number;
  /** An independent stream derived from this one's seed and a label (not its position). */
  fork: (...label: readonly (string | number)[]) => Rng;
};

/** A seeded generator. Strings and numbers are hashed, so `createRng('world', 7)` works. */
export function createRng(...seed: readonly (string | number)[]): Rng {
  const root = hashSeed(...seed);
  // SplitMix32 expands the 32-bit seed into sfc32's four words.
  let s = root;
  const splitmix = (): number => {
    s = (s + 0x9e3779b9) | 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = splitmix();
  let b = splitmix();
  let c = splitmix();
  let d = splitmix();
  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  // Discard the first outputs: sfc32 mixes its state over its first few steps.
  for (let i = 0; i < 12; i++) next();

  const rng: Rng = {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, maxExclusive) => min + Math.floor((maxExclusive - min) * next()),
    chance: (p) => next() < p,
    pick: (items) => {
      if (items.length === 0) throw new Error('pick() from an empty list');
      return items[Math.floor(items.length * next())] as (typeof items)[number]; // index < length
    },
    normal: () => {
      // 1 − u keeps the log argument in (0, 1].
      const u = 1 - next();
      const v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    fork: (...label) => createRng(root, ...label),
  };
  return rng;
}
