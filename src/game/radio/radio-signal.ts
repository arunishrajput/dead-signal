import type { RadioItemTuning } from '@content/schemas/radio.schema';

/** A station placed in the world: where it's sent from (null: everywhere alike). */
export type PlacedStation = {
  readonly id: string;
  readonly freqKhz: number;
  readonly at: { readonly x: number; readonly z: number } | null;
  readonly clearM: number;
  readonly rangeM: number;
  readonly antennaOnly: boolean;
};

/** Where the listener stands and which way they face (yaw 0 faces −z, + turns left). */
export type Listener = { readonly x: number; readonly z: number; readonly yawRad: number };

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (u: number): number => u * u * (3 - 2 * u);

/**
 * A station's strength where the listener is (P11.7, GDD §7.3), 0 … 1: full within `clearM`,
 * easing to nothing at `rangeM`; without the antenna raised a share of that (none for an
 * antenna-only station), with it raised a lobe that peaks facing the source (direction-finding:
 * the needle and clarity rise as heading and position line up).
 */
export function stationStrength(
  station: PlacedStation,
  listener: Listener,
  antenna: boolean,
  t: Pick<RadioItemTuning, 'withoutAntenna' | 'antennaFloor' | 'antennaPower'>,
): number {
  if (!antenna && station.antennaOnly) return 0;
  if (!station.at) return antenna ? 1 : t.withoutAntenna;
  const dx = station.at.x - listener.x;
  const dz = station.at.z - listener.z;
  const d = Math.hypot(dx, dz);
  const reach =
    d <= station.clearM
      ? 1
      : 1 - smooth(clamp01((d - station.clearM) / (station.rangeM - station.clearM)));
  if (!antenna) return reach * t.withoutAntenna;
  if (d < 1e-3) return reach;
  // Facing: yaw 0 looks along −z.
  const fx = -Math.sin(listener.yawRad);
  const fz = -Math.cos(listener.yawRad);
  const cos = (fx * dx + fz * dz) / d;
  const lobe = ((1 + cos) / 2) ** t.antennaPower;
  return reach * (t.antennaFloor + (1 - t.antennaFloor) * lobe);
}

/**
 * The station nearest the dial within `lostKhz` and how far off it is, or null. `onAir` leaves
 * out stations off the air now (P15.6: a ghost broadcast outside its hours).
 */
export function tunedStation<S extends PlacedStation>(
  freqKhz: number,
  stations: readonly S[],
  lostKhz: number,
  onAir?: (station: S) => boolean,
): { readonly station: S; readonly detuneKhz: number } | null {
  let best: S | null = null;
  let off = Number.POSITIVE_INFINITY;
  for (const s of stations) {
    if (onAir && !onAir(s)) continue;
    const d = Math.abs(freqKhz - s.freqKhz);
    if (d < off) {
      off = d;
      best = s;
    }
  }
  return best && off < lostKhz ? { station: best, detuneKhz: freqKhz - best.freqKhz } : null;
}

/**
 * Static as a warning (GDD §7.3): the hiss from the nearest tagged source (creatures, P13), 0 … 1:
 * `(1 − d / rangeM)^power` inside `rangeM`. Proximity, not direction.
 */
export function proximityStatic(
  sources: readonly { readonly x: number; readonly z: number }[],
  listener: { readonly x: number; readonly z: number },
  rangeM: number,
  power: number,
): number {
  let s = 0;
  for (const src of sources) {
    const d = Math.hypot(src.x - listener.x, src.z - listener.z);
    if (d < rangeM) s = Math.max(s, (1 - d / rangeM) ** power);
  }
  return s;
}

/** The dial moved by `khz`, kept in the band. */
export function tuneDial(freqKhz: number, khz: number, band: RadioItemTuning['band']): number {
  return Math.min(band.maxKhz, Math.max(band.minKhz, freqKhz + khz));
}
