import { FootstepsSchema } from '../schemas/footsteps.schema';

/**
 * What Kalaghat sounds like underfoot (P9.5, GDD §7.4): Kenney's CC0 steps (Impact Sounds, RPG
 * Audio) per surface, tin and glass layered over stone, and synthesized squelch and splash for mud
 * and water. Speeds from `content/tuning/player.ts`: crouch 0.9, walk 1.6, sprint 5.2 m/s.
 */
export const FOOTSTEPS = FootstepsSchema.parse({
  surfaces: {
    stone: [{ sounds: 'sfx/step-concrete', count: 5, gain: 1 }],
    dirt: [{ sounds: 'sfx/step-dirt', count: 10, gain: 0.8 }],
    grass: [{ sounds: 'sfx/step-grass', count: 5, gain: 0.75 }],
    gravel: [{ sounds: 'sfx/step-gravel', count: 5, gain: 0.85 }],
    mud: [
      { sounds: 'sfx/step-dirt', count: 10, gain: 0.55, rate: 0.85 },
      { synth: 'squelch', gain: 0.7 },
    ],
    wood: [{ sounds: 'sfx/step-wood', count: 5, gain: 0.95 }],
    tin: [
      { sounds: 'sfx/step-concrete', count: 5, gain: 0.55 },
      { sounds: 'sfx/step-tin', count: 3, gain: 0.45 },
    ],
    glass: [
      { sounds: 'sfx/step-concrete', count: 5, gain: 0.6 },
      { sounds: 'sfx/step-glass', count: 3, gain: 0.4 },
    ],
    puddle: [
      { sounds: 'sfx/step-concrete', count: 5, gain: 0.35, rate: 0.9 },
      { synth: 'splash', gain: 0.85 },
    ],
    carpet: [{ sounds: 'sfx/step-carpet', count: 5, gain: 0.8 }],
  },
  soaked: { from: 0.6, becomes: { dirt: 'mud' } },
  wet: { surfaces: ['stone', 'dirt', 'gravel', 'wood', 'tin'], from: 0.35, gain: 0.3 },
  roadPuddles: { surface: 'stone', share: 0.12, cellM: 0.8, from: 0.4 },
  speed: { mps: [0.9, 1.6, 5.2], gain: [0.35, 0.6, 1] },
  jitter: { gain: 0.15, rate: 0.05 },
  pan: 0.12,
  landing: { minFallMps: 1.5, gainPerMps: 0.12, maxGain: 1.4, rate: 0.92 },
  jumpGain: 0.4,
  synthVariants: 4,
});
