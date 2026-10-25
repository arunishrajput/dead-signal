/**
 * A square window of samples on a 1 m grid that follows a point (the camera) around the world,
 * stored toroidally: the sample for integer metre (ix, iz) lives in slot (ix mod size, iz mod
 * size), so moving the window only rewrites the rows and columns that came into it (ARCHITECTURE
 * §10.2, grass). Each slot holds `channels` floats; a shader reads them back with the same modulo.
 * Refilling is budgeted per frame: slots not yet refilled hold `cleared` (e.g. zero density), so
 * a teleport shows nothing stale while it catches up, nearest rows first. Pure: no three.js.
 */
export type RingField = {
  /** Slots per side. */
  readonly size: number;
  readonly channels: number;
  /** `size × size × channels` floats, row-major by z then x (a texture's layout). */
  readonly data: Float32Array;
  /**
   * Centres the window on (x, z) and refills up to `budget` stale slots, nearest the centre
   * first. True if any slot changed (refilled or cleared): upload the data.
   */
  update(x: number, z: number, budget: number): boolean;
  /** Slots in the window still waiting to be refilled. */
  readonly pending: number;
  /** Forgets every sample (the sampler's world changed). */
  invalidate(): void;
};

/** Writes the `channels` values for integer metre (ix, iz) into `out` from `offset`. */
export type RingSampler = (ix: number, iz: number, out: Float32Array, offset: number) => void;

const EMPTY = 0x7fffffff;

export function createRingField(
  size: number,
  channels: number,
  sample: RingSampler,
  cleared: readonly number[] = [],
): RingField {
  if (!Number.isInteger(size) || size < 2) throw new Error(`ring field size ${size}`);
  const data = new Float32Array(size * size * channels);
  // Which integer metre each slot holds (EMPTY: none), and whether it's waiting to be refilled.
  const keyX = new Int32Array(size * size).fill(EMPTY);
  const keyZ = new Int32Array(size * size).fill(EMPTY);
  const stale = new Uint8Array(size * size);
  const half = Math.floor(size / 2);
  // Window offsets (col + row × size) nearest the centre first.
  const order = Array.from({ length: size * size }, (_, i) => i);
  const d2 = (i: number): number => ((i % size) - half) ** 2 + (Math.floor(i / size) - half) ** 2;
  order.sort((a, b) => d2(a) - d2(b) || a - b);
  let originX = Number.NaN;
  let originZ = Number.NaN;
  let pending = 0;
  /** Every offset before it has been refilled since the window last moved. */
  let cursor = 0;
  const slotOf = (i: number): number => ((i % size) + size) % size;

  const clear = (slot: number): void => {
    for (let c = 0; c < channels; c++) data[slot * channels + c] = cleared[c] ?? 0;
  };

  return {
    size,
    channels,
    data,
    update(x, z, budget) {
      const ox = Math.floor(x) - half;
      const oz = Math.floor(z) - half;
      let changed = false;
      if (ox !== originX || oz !== originZ) {
        // Slots whose metre left the window take the new one and wait, cleared, for a refill.
        originX = ox;
        originZ = oz;
        pending = 0;
        cursor = 0;
        for (let row = 0; row < size; row++) {
          const iz = oz + row;
          const sz = slotOf(iz);
          for (let col = 0; col < size; col++) {
            const ix = ox + col;
            const slot = sz * size + slotOf(ix);
            if (keyX[slot] !== ix || keyZ[slot] !== iz) {
              keyX[slot] = ix;
              keyZ[slot] = iz;
              if (!stale[slot]) {
                stale[slot] = 1;
                clear(slot);
                changed = true;
              }
            }
            if (stale[slot]) pending++;
          }
        }
      }
      while (pending > 0 && budget > 0 && cursor < order.length) {
        const offset = order[cursor++] ?? 0;
        const ix = ox + (offset % size);
        const iz = oz + Math.floor(offset / size);
        const slot = slotOf(iz) * size + slotOf(ix);
        if (!stale[slot]) continue;
        sample(ix, iz, data, slot * channels);
        stale[slot] = 0;
        pending--;
        budget--;
        changed = true;
      }
      return changed;
    },
    get pending() {
      return pending;
    },
    invalidate() {
      keyX.fill(EMPTY);
      keyZ.fill(EMPTY);
      stale.fill(0);
      originX = Number.NaN;
      originZ = Number.NaN;
      pending = 0;
    },
  };
}
