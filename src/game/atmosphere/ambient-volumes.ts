/**
 * Interior ambient overrides (P6.4, ARCHITECTURE §9.3; buildings' rooms register them, P10.5):
 * boxes that dim the sky's fill (hemisphere) and environment while the camera is inside, so a
 * room isn't lit by a sky it can't see. Each box fades in over `fadeM` from its walls; overlapping
 * boxes multiply. A box may name the room's reverb space (`innermost` finds it for the reverb
 * zones). Pure and allocation-free per query.
 */

export type AmbientVolume = {
  /** World-space box corners (min < max on every axis). */
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  /** Hemisphere fill scale deep inside (0 dark … 1 unchanged). */
  readonly ambient: number;
  /** Environment (sky reflection and diffuse) scale deep inside. */
  readonly environment: number;
  /** Distance inside the walls over which the override fades in, m (> 0). */
  readonly fadeM: number;
  /** The room's reverb space (`content/audio/reverb.ts`), heard inside it (P10.5). */
  readonly reverb?: string;
};

export type AmbientScale = { ambient: number; environment: number };

export type AmbientVolumes = {
  /** Adds a volume; returns its remover. */
  add(volume: AmbientVolume): () => void;
  /** The scales at a point, written into `out`. */
  at(x: number, y: number, z: number, out: AmbientScale): AmbientScale;
  /** How far inside any volume a point is, 0 (outside) … 1 (past every fade): audio's interior. */
  inside(x: number, y: number, z: number): number;
  /**
   * The volume a point is deepest inside (the highest weight; on a tie, the smallest box: a room
   * inside a bigger one), or null outside every volume.
   */
  innermost(x: number, y: number, z: number): AmbientVolume | null;
  readonly count: number;
};

/** A box's volume, m³ (the tie-break between equally deep volumes). */
const size = (v: AmbientVolume): number =>
  (v.max[0] - v.min[0]) * (v.max[1] - v.min[1]) * (v.max[2] - v.min[2]);

/** How far inside the box a point is, as a 0–1 weight over `fadeM` (0 outside). */
export function volumeWeight(v: AmbientVolume, x: number, y: number, z: number): number {
  const inside = Math.min(
    x - v.min[0],
    v.max[0] - x,
    y - v.min[1],
    v.max[1] - y,
    z - v.min[2],
    v.max[2] - z,
  );
  if (inside <= 0) return 0;
  return Math.min(1, inside / v.fadeM);
}

export function createAmbientVolumes(): AmbientVolumes {
  const volumes: AmbientVolume[] = [];
  return {
    add(volume) {
      volumes.push(volume);
      return () => {
        const i = volumes.indexOf(volume);
        if (i >= 0) volumes.splice(i, 1);
      };
    },
    inside(x, y, z) {
      let w = 0;
      for (const v of volumes) w = Math.max(w, volumeWeight(v, x, y, z));
      return w;
    },
    innermost(x, y, z) {
      let best: AmbientVolume | null = null;
      let bestW = 0;
      for (const v of volumes) {
        const w = volumeWeight(v, x, y, z);
        if (w <= 0 || w < bestW) continue;
        if (w > bestW || !best || size(v) < size(best)) {
          best = v;
          bestW = w;
        }
      }
      return best;
    },
    at(x, y, z, out) {
      out.ambient = 1;
      out.environment = 1;
      for (const v of volumes) {
        const w = volumeWeight(v, x, y, z);
        if (w === 0) continue;
        out.ambient *= 1 + (v.ambient - 1) * w;
        out.environment *= 1 + (v.environment - 1) * w;
      }
      return out;
    },
    get count() {
      return volumes.length;
    },
  };
}
