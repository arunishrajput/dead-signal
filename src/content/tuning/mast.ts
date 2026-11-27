/**
 * The relay station's mast (P16.3, GDD §4 Night 1, §13: "red aviation lights on the mast as the
 * recurring eye"): a 120 m lattice on the ridge, its red lights blinking every night though the
 * station has had no power for eleven years. Seen from anywhere in the valley: the lights are
 * drawn always and pierce the fog; the lattice only within `latticeM`.
 */
export const MAST_TUNING = {
  /** Its foot: the relay station's POI plus this offset (world axes, m). */
  poi: 'poi:relay-station',
  offsetM: [0, 14] as readonly [number, number],
  heightM: 120,
  /** The lattice's square section at the foot and the top, and each braced section's height. */
  baseM: 7,
  topM: 1.4,
  sectionM: 6,
  /** Members: the corner legs and the cross-braces (square sections, m). */
  legM: 0.24,
  braceM: 0.09,
  /** Galvanized steel gone dark. */
  color: '#5a5c5e',
  /**
   * The ladder up its south face (P17.4, GDD §4 Night 5: "the mast climb in a storm"), on the
   * face's outside following its taper, from the foot to the feeder's junction box below the
   * first lights, where the line was cut in 1986: the tower speaks with no power.
   */
  ladder: {
    /** Out from the south face, m. */
    outM: 0.42,
    /** Between its rails, its rungs' spacing, its members' size, m. */
    widthM: 0.5,
    rungM: 0.3,
    railM: 0.05,
    /** Where it ends up the mast (the junction box's platform), m. */
    topM: 30,
    /** Climbing, up or down, m/s. */
    climbMps: 0.9,
    /** The foot's spot: its height above the ground, m. */
    spotM: 1.2,
  },
  /** Drawn while the eye is within this of its foot (m): the camera's far plane clips it beyond. */
  latticeM: 500,
  /** The aviation lights: heights (m), the halo card's size and the red. */
  lights: {
    heightsM: [32, 64, 96, 120],
    haloM: 5,
    coreShare: 0.18,
    color: '#ff2414',
    intensity: 2.2,
    /** A blink every `periodS`, on for `onShare` of it; the levels fade over `edgeS`. */
    periodS: 2,
    onShare: 0.45,
    edgeS: 0.12,
    /** By day they're near invisible; at night full. */
    dayLevel: 0.15,
    /** How much of the fog's veil they cut through (0: fogged like anything, 1: none). */
    pierce: 0.75,
    /**
     * Beyond the camera's far plane (500 m) a light is drawn this far along its ray, scaled to
     * keep its angular size; never smaller on screen than `minAngleRad` (points across the valley).
     */
    drawWithinM: 470,
    minAngleRad: 0.009,
  },
} as const;
