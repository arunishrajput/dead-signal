/**
 * Sun and moon positions (P6.2) from a simple model: the sun on its daily circle for a latitude
 * and a day of the year; the moon on the same kind of circle, trailing the sun by its phase
 * (new moon with the sun, full moon opposite it). World axes: +x east, +y up, +z north
 * (ARCHITECTURE §10.1). Good to a degree or two, which is all a sky needs. Pure, no allocation.
 */

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Earth's axial tilt, degrees. */
const OBLIQUITY_DEG = 23.44;

/** A direction toward a body, world axes (unit length). */
export type Direction = { x: number; y: number; z: number };

export type CelestialSettings = {
  /** Observer latitude, degrees (north positive). */
  readonly latitudeDeg: number;
  /** Day of the year (1 = 1 January) of game day 0. */
  readonly dayOfYear0: number;
  /** The clock time at which the sun is highest (local solar noon), minutes after midnight. */
  readonly solarNoonMin: number;
};

/** The sun's declination on a day of the year, radians (Cooper's approximation). */
export function sunDeclination(dayOfYear: number): number {
  return OBLIQUITY_DEG * DEG * Math.sin((TAU * (284 + dayOfYear)) / 365);
}

/**
 * Writes into `out` the direction toward a body at hour angle `hourAngle` (radians, 0 at its
 * highest, growing westward) and declination `declination`, for latitude `latitude` (radians).
 */
export function equatorialToWorld(
  hourAngle: number,
  declination: number,
  latitude: number,
  out: Direction,
): Direction {
  const sinD = Math.sin(declination);
  const cosD = Math.cos(declination);
  const sinL = Math.sin(latitude);
  const cosL = Math.cos(latitude);
  const cosH = Math.cos(hourAngle);
  out.x = -cosD * Math.sin(hourAngle);
  out.y = sinL * sinD + cosL * cosD * cosH;
  out.z = cosL * sinD - sinL * cosD * cosH;
  return out;
}

/** The sun's hour angle at `minutes` game time, radians. */
function sunHourAngle(minutes: number, s: CelestialSettings): number {
  return ((minutes - s.solarNoonMin) / 1440) * TAU;
}

/** Writes the direction toward the sun at `minutes` since game day 0 into `out`. */
export function sunDirection(minutes: number, s: CelestialSettings, out: Direction): Direction {
  const day = s.dayOfYear0 + minutes / 1440;
  return equatorialToWorld(sunHourAngle(minutes, s), sunDeclination(day), s.latitudeDeg * DEG, out);
}

/**
 * Writes the direction toward the moon into `out`. `phase` in [0, 1): 0 new, 0.25 first quarter,
 * 0.5 full, 0.75 last quarter. The moon trails the sun by `phase` of a day, and its declination
 * swings from the sun's (new) to the opposite (full): a summer full moon rides low.
 */
export function moonDirection(
  minutes: number,
  phase: number,
  s: CelestialSettings,
  out: Direction,
): Direction {
  const day = s.dayOfYear0 + minutes / 1440;
  return equatorialToWorld(
    sunHourAngle(minutes, s) - phase * TAU,
    sunDeclination(day) * Math.cos(phase * TAU),
    s.latitudeDeg * DEG,
    out,
  );
}

/** The lit fraction of the moon's disc for a phase in [0, 1): 0 new, 1 full. */
export function moonIllumination(phase: number): number {
  return (1 - Math.cos(phase * TAU)) / 2;
}

/** A direction's elevation above the horizon, degrees. */
export function elevationDeg(d: Direction): number {
  return Math.asin(Math.max(-1, Math.min(1, d.y))) / DEG;
}

/**
 * The north celestial pole for a latitude (unit vector): the axis the stars turn about, tilted up
 * from the north horizon by the latitude.
 */
export function celestialPole(latitudeDeg: number, out: Direction): Direction {
  out.x = 0;
  out.y = Math.sin(latitudeDeg * DEG);
  out.z = Math.cos(latitudeDeg * DEG);
  return out;
}

/**
 * How far the stars have turned about the pole at `minutes`, radians: a sidereal day is ~4 min
 * shorter than a solar one.
 */
export function siderealAngle(minutes: number): number {
  return ((minutes / 1436.07) % 1) * TAU;
}
