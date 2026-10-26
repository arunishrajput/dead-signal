import { AmbienceSchema } from '../schemas/ambience.schema';

/**
 * Kalaghat's night (P9.4, GDD §12): crickets over the meadows and terraces, frogs in the paddies
 * and by the Syahi Gad (louder in the rain), the river itself, owls in the deodars, jackals on the
 * open slopes, the town's strays and its creaking timber; thunder from the storm's strikes.
 * Levels: the beds' raw output is ~−31 LUFS (insects, density 1), ~−40 (frogs), ~−28 (water at
 * flow 0.9); one-shots peak at 0.8 before `gain` and distance.
 */
export const AMBIENCE = AmbienceSchema.parse({
  beds: [
    {
      id: 'bed:insects',
      source: 'insects',
      zones: {
        meadow: 1,
        terraces: 0.9,
        forest: 0.55,
        grove: 0.6,
        scar: 0.5,
        town: 0.35,
        river: 0.3,
      },
      gain: 1,
      amount: 0.9,
      day: 0.12,
      night: 1,
      // Crickets fall quiet in a downpour.
      rain: -0.85,
    },
    {
      id: 'bed:frogs',
      source: 'frogs',
      zones: { terraces: 1, meadow: 0.7, river: 0.8, town: 0.15 },
      gain: 1.6,
      amount: 0.7,
      amountRain: 0.3,
      day: 0.05,
      night: 1,
      // Monsoon frogs sing loudest in the rain.
      rain: 0.8,
    },
    {
      id: 'bed:river',
      source: 'water',
      zones: { river: 1 },
      gain: 1.8,
      amount: 0.8,
      amountRain: 0.2,
      day: 1,
      night: 1,
      rain: 0.25,
    },
  ],
  oneShots: [
    {
      id: 'shot:owl',
      synth: 'owl',
      variants: 3,
      zones: { forest: 1, grove: 1.2, terraces: 0.4 },
      everyS: [25, 70],
      distanceM: [35, 140],
      heightM: [4, 14],
      gain: 0.45,
      falloff: 'far',
      day: 0,
      night: 1,
      rain: -0.7,
    },
    {
      id: 'shot:jackals',
      synth: 'jackals',
      variants: 3,
      zones: { meadow: 1, scar: 1, terraces: 0.6, forest: 0.3 },
      everyS: [70, 200],
      distanceM: [150, 420],
      heightM: [0, 6],
      gain: 0.75,
      falloff: 'far',
      day: 0,
      night: 1,
      rain: -0.6,
    },
    {
      id: 'shot:dog',
      synth: 'dog',
      variants: 3,
      zones: { town: 1, terraces: 0.5 },
      everyS: [45, 120],
      distanceM: [80, 300],
      heightM: [0, 3],
      gain: 0.6,
      falloff: 'far',
      day: 0.3,
      night: 1,
      rain: -0.5,
    },
    {
      id: 'shot:creak',
      sounds: 'sfx/creak-wood',
      variants: 3,
      zones: { town: 1, interior: 1 },
      everyS: [12, 40],
      distanceM: [6, 25],
      heightM: [1, 4],
      gain: 0.35,
      falloff: 'near',
      day: 1,
      night: 1,
      // Wind and rain work the timber.
      rain: 0.5,
    },
  ],
  rainHardness: { default: 0.15, zones: { town: 0.75, interior: 0.95 } },
  thunder: { variants: 2, classM: [1500, 4000], emitterM: 80, heightM: 40, gain: 0.9 },
  crossfadeS: 2,
  river: { nearM: 15, farM: 140 },
  night: { duskFrom: '18:30', duskTo: '19:30', dawnFrom: '05:00', dawnTo: '06:00' },
  tickHz: 10,
});
