import type { ListenersTuning } from '@content/tuning/listeners';

/**
 * Where a Listener's grab throws the player (P14.6, GDD §7.7): `shuntM` straight back from their
 * facing, into darkness. Bearings round straight behind are tried in order; the first that is
 * dark (lamp light under `darkLight`) wins, else the darkest usable one. A bearing is usable when
 * the probe says so (inside the world, not in a river, nothing standing over it: the system's
 * rays) and its ground is within `maxDropM` of the player's feet. With none usable at the full
 * distance, nearer rings are tried; with none at all, the player stays where they are. Pure: the
 * world comes in through `probe`.
 */

/** What the probe found at a spot. */
export type ShuntSpot = {
  /** Usable: inside the world, out of the rivers, clear overhead. */
  ok: boolean;
  /** The ground's height there. */
  y: number;
  /** Lamp light there (0–1, `LightManager.lightAt` at the chest). */
  light: number;
};

export type ShuntProbe = (x: number, z: number, out: ShuntSpot) => ShuntSpot;

export type Shunt = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The bearing taken off straight behind (degrees, positive turning left), or null: stayed. */
  readonly bearingDeg: number | null;
  readonly dark: boolean;
};

/** Of the full distance, the nearer rings tried when nothing at it is usable. */
const RINGS = [1, 0.66, 0.4] as const;

/**
 * The spot behind the player at (px, py, pz) facing `yawRad` (the pose's convention: 0 faces −z,
 * positive turns left) the grab shunts them to.
 */
export function chooseShunt(
  px: number,
  py: number,
  pz: number,
  yawRad: number,
  g: ListenersTuning['grab'],
  probe: ShuntProbe,
): Shunt {
  const spot: ShuntSpot = { ok: false, y: 0, light: 0 };
  for (const ring of RINGS) {
    const m = g.shuntM * ring;
    let best: Shunt | null = null;
    let bestLight = Number.POSITIVE_INFINITY;
    for (const bearing of g.bearingsDeg) {
      // Facing yaw + π + bearing: the direction (−sin, −cos) of it.
      const a = yawRad + Math.PI + (bearing * Math.PI) / 180;
      const x = px - Math.sin(a) * m;
      const z = pz - Math.cos(a) * m;
      probe(x, z, spot);
      if (!spot.ok || Math.abs(spot.y - py) > g.maxDropM) continue;
      if (spot.light < g.darkLight) return { x, y: spot.y, z, bearingDeg: bearing, dark: true };
      if (spot.light < bestLight) {
        bestLight = spot.light;
        best = { x, y: spot.y, z, bearingDeg: bearing, dark: false };
      }
    }
    if (best) return best;
  }
  return { x: px, y: py, z: pz, bearingDeg: null, dark: false };
}
