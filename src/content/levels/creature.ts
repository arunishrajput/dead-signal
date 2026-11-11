import { LevelSchema } from '../schemas/level.schema';
import { GREYBOX_PALETTE } from './greybox';

/**
 * The creature showcase (BUILD_PLAN P13.5, `?level=creature`): a flat dirt yard at night where the
 * Chudail walks a loop (a rounded rectangle round the `loop` marker) at every speed in turn, for
 * screenshots and the foot-sliding check. Smooth hills under the far straight and a 15 cm step on
 * the near one show the feet's IK on uneven ground. The player spawns at `spawn`, 6 m outside the
 * near straight, facing the loop (yaw 0, −z); `closeup` stands 1.5 m off the near straight for a
 * close look at the feet.
 */
export const CREATURE_LEVEL = LevelSchema.parse({
  id: 'level:creature',
  showcase: 'creature',
  spawn: { position: [0, 0, 8], yawDeg: 0 },
  markers: {
    spawn: [0, 0, 8],
    loop: [0, 0, -2],
    closeup: [3, 0, 3.5],
    step: [3, 0.15, 2],
  },
  solids: [
    { kind: 'box', center: [0, -0.5, -3], size: [40, 1, 34], surface: 'dirt' },
    {
      kind: 'hills',
      center: [0, 0, -6],
      size: [12, 5],
      cells: [24, 10],
      amplitude: 0.45,
      surface: 'dirt',
    },
    { kind: 'box', center: [3, 0.075, 2], size: [3, 0.15, 2.4], surface: 'stone' },
  ],
  palette: GREYBOX_PALETTE,
  lighting: {
    background: '#05070b',
    ambient: { color: '#6a7a99', intensity: 0.16 },
    // A low moon from behind the player's left: her front is lit, her shadow falls away.
    moon: { color: '#b8c8e6', intensity: 1.4, position: [-12, 16, 18], shadowHalfExtentM: 18 },
  },
});

export type CreatureShowcaseMode = 'creep' | 'walk' | 'run' | 'sprint' | 'crawl';

/** The loop and the order of speeds she walks it at (P13.5). */
export const CREATURE_SHOWCASE = {
  /** The loop: a rounded rectangle about the `loop` marker, half sizes and corner radius, m. */
  loop: { halfXM: 6, halfZM: 4, cornerM: 1.6, cornerPoints: 3 },
  /** Each speed for this long, in turn, then round again (a debug pin holds one). */
  cycle: [
    { mode: 'creep', seconds: 10 },
    { mode: 'walk', seconds: 12 },
    { mode: 'run', seconds: 8 },
    { mode: 'sprint', seconds: 6 },
    { mode: 'crawl', seconds: 6 },
  ] as const satisfies readonly { mode: CreatureShowcaseMode; seconds: number }[],
  /** How wrong she moves unless the debug hook says otherwise (the brain's stalking value). */
  wrongness: 0.55,
  /** She starts on the near straight, here along it (0–1 of the loop). */
  startShare: 0,
} as const;
