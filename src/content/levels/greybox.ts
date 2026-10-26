import { LevelSchema } from '../schemas/level.schema';

/** The greybox look per surface, shared by the other test levels. */
export const GREYBOX_PALETTE = {
  stone: { color: '#6b6f73', roughness: 0.9 },
  dirt: { color: '#4f463d', roughness: 0.95 },
  grass: { color: '#46553a', roughness: 0.95 },
  gravel: { color: '#77736c', roughness: 0.95 },
  mud: { color: '#3b2f25', roughness: 0.8 },
  wood: { color: '#7a5a3a', roughness: 0.85 },
  tin: { color: '#8a9096', roughness: 0.45, metalness: 0.7 },
  glass: { color: '#9ab0b8', roughness: 0.1 },
  puddle: { color: '#232c36', roughness: 0.12 },
  carpet: { color: '#6a2e2e', roughness: 1 },
} as const;

/**
 * The player test level (BUILD_PLAN P2.2, `?level=greybox`). Ahead of the spawn (−z), left to
 * right: ramps at 20°/35°/50° (the player's max slope is 46°, GDD §7.1), stairs with 0.18 m and
 * 0.4 m steps (autostep 0.35 m), boxes and two ledges, a 1.4 m tunnel (standing 1.75 m, crouched
 * 1.15 m) and a closed room whose doorway faces away from the moon (the dark-room flashlight test).
 * Behind the spawn: surface patches, a patch of hills and an 80 m sprint lane. A wall rings it all.
 */
export const GREYBOX = LevelSchema.parse({
  id: 'level:greybox',
  spawn: { position: [0, 0, 6], yawDeg: 0 },
  markers: {
    spawn: [0, 0, 6],
    ramp20Bottom: [-19, 0, -3.5],
    ramp35Bottom: [-16, 0, -3.5],
    ramp50Bottom: [-13, 0, -3.5],
    ramp35Top: [-16, 2, -8],
    stairsLowBottom: [-8.5, 0, -3.5],
    stairsLowTop: [-8.5, 1.8, -8.5],
    stairsHighBottom: [-5.5, 0, -3.5],
    stairsHighTop: [-5.5, 2, -8.5],
    ledgeLow: [2.5, 0.3, -5],
    ledgeHigh: [4.5, 0.45, -5],
    tunnelEntrance: [10.1, 0, -3.5],
    tunnelMid: [10.1, 0, -7],
    tunnelExit: [10.1, 0, -10.5],
    doorway: [21, 0, -7.2],
    roomCenter: [17.2, 0.02, -7.2],
    hills: [-12, 0, 12],
    gravel: [2, 0.02, 11],
    mud: [6, 0.02, 11],
    puddle: [10, 0.01, 11],
    grass: [2, 0.02, 15],
    tin: [6, 0.02, 15],
    carpet: [10, 0.02, 15],
    laneStart: [-40, 0, 25],
    laneEnd: [40, 0, 25],
  },
  // The room and the tunnel are roofed: no rain inside (P7.4).
  shelters: [
    { min: [14, 0, -10.4], max: [20.4, 3.2, -4] },
    { min: [9, 0, -10], max: [11.2, 1.7, -4] },
  ],
  solids: [
    // Ground and the boundary wall.
    { kind: 'box', center: [0, -0.5, 0], size: [90, 1, 90], surface: 'dirt' },
    { kind: 'box', center: [0, 0.75, -44.75], size: [90, 1.5, 0.5], surface: 'stone' },
    { kind: 'box', center: [0, 0.75, 44.75], size: [90, 1.5, 0.5], surface: 'stone' },
    { kind: 'box', center: [-44.75, 0.75, 0], size: [0.5, 1.5, 89], surface: 'stone' },
    { kind: 'box', center: [44.75, 0.75, 0], size: [0.5, 1.5, 89], surface: 'stone' },

    // Ramps, each topping out at 2 m with a landing.
    {
      kind: 'ramp',
      start: [-19, 0, -4],
      angleDeg: 20,
      rise: 2,
      width: 2.5,
      landing: 3,
      surface: 'stone',
    },
    {
      kind: 'ramp',
      start: [-16, 0, -4],
      angleDeg: 35,
      rise: 2,
      width: 2.5,
      landing: 3,
      surface: 'stone',
    },
    {
      kind: 'ramp',
      start: [-13, 0, -4],
      angleDeg: 50,
      rise: 2,
      width: 2.5,
      landing: 3,
      surface: 'stone',
    },

    // Stairs: climbable 0.18 m steps, and 0.4 m steps above the autostep height.
    {
      kind: 'stairs',
      start: [-8.5, 0, -4],
      stepRise: 0.18,
      stepRun: 0.3,
      steps: 10,
      width: 2.5,
      landing: 3,
      surface: 'wood',
    },
    {
      kind: 'stairs',
      start: [-5.5, 0, -4],
      stepRise: 0.4,
      stepRun: 0.45,
      steps: 5,
      width: 2.5,
      landing: 3,
      surface: 'stone',
    },

    // Boxes: a crate, a step-up ledge (0.3 m), a blocking ledge (0.45 m), a pillar, a turned crate.
    { kind: 'box', center: [0.5, 0.5, -6], size: [1, 1, 1], surface: 'wood' },
    { kind: 'box', center: [2.5, 0.15, -5], size: [1.2, 0.3, 1.2], surface: 'stone' },
    { kind: 'box', center: [4.5, 0.225, -5], size: [1.2, 0.45, 1.2], surface: 'stone' },
    { kind: 'box', center: [3, 1.25, -9], size: [1, 2.5, 1], surface: 'stone' },
    { kind: 'box', center: [5.5, 0.4, -8], size: [0.8, 0.8, 0.8], yawDeg: 30, surface: 'wood' },

    // Tunnel: 1.6 m wide, 1.4 m clear, 6 m long.
    { kind: 'box', center: [9.15, 0.7, -7], size: [0.3, 1.4, 6], surface: 'stone' },
    { kind: 'box', center: [11.05, 0.7, -7], size: [0.3, 1.4, 6], surface: 'stone' },
    { kind: 'box', center: [10.1, 1.55, -7], size: [2.2, 0.3, 6], surface: 'stone' },

    // Room: 6 × 6 × 3 m inside, doorway (1 × 2.1 m) in the +x wall, wooden floor and a table.
    { kind: 'box', center: [17.2, 1.5, -4.1], size: [6.4, 3, 0.2], surface: 'stone' },
    { kind: 'box', center: [17.2, 1.5, -10.3], size: [6.4, 3, 0.2], surface: 'stone' },
    { kind: 'box', center: [14.1, 1.5, -7.2], size: [0.2, 3, 6], surface: 'stone' },
    { kind: 'box', center: [20.3, 1.5, -5.45], size: [0.2, 3, 2.5], surface: 'stone' },
    { kind: 'box', center: [20.3, 1.5, -8.95], size: [0.2, 3, 2.5], surface: 'stone' },
    { kind: 'box', center: [20.3, 2.55, -7.2], size: [0.2, 0.9, 1], surface: 'stone' },
    { kind: 'box', center: [17.2, 3.1, -7.2], size: [6.4, 0.2, 6.4], surface: 'stone' },
    { kind: 'box', center: [17.2, 0.01, -7.2], size: [6, 0.02, 6], surface: 'wood' },
    { kind: 'box', center: [15.5, 0.4, -9], size: [1.2, 0.8, 0.8], surface: 'wood' },

    // Surface patches (raised 1–2 cm; the capsule rides over the lip).
    { kind: 'box', center: [2, 0.01, 11], size: [3, 0.02, 3], surface: 'gravel' },
    { kind: 'box', center: [6, 0.01, 11], size: [3, 0.02, 3], surface: 'mud' },
    { kind: 'box', center: [10, 0.005, 11], size: [2.5, 0.01, 2], surface: 'puddle' },
    { kind: 'box', center: [2, 0.01, 15], size: [3, 0.02, 3], surface: 'grass' },
    { kind: 'box', center: [6, 0.01, 15], size: [2, 0.02, 2], surface: 'tin' },
    { kind: 'box', center: [10, 0.01, 15], size: [2, 0.02, 2], surface: 'carpet' },

    // Hills (a heightfield collider).
    {
      kind: 'hills',
      center: [-12, 0, 12],
      size: [12, 12],
      cells: [24, 24],
      amplitude: 0.9,
      surface: 'grass',
    },
  ],
  crates: [
    { center: [1.8, 0.25, -7.5], size: 0.5 },
    { center: [1.1, 0.25, -8.3], size: 0.5, yawDeg: 20 },
  ],
  palette: GREYBOX_PALETTE,
  lighting: {
    background: '#0b0e14',
    ambient: { color: '#8a9ab8', intensity: 0.06 },
    // From behind-left of the spawn, so the features face the light and the room's +x doorway
    // faces away from it.
    moon: {
      color: '#a8bcdf',
      intensity: 1.1,
      position: [-25, 35, 30],
      shadowHalfExtentM: 34,
    },
  },
});
