import { WorldLayoutSchema } from '../schemas/world.schema';

/**
 * Kalaghat (GDD §6.1): a ≈2 × 2 km bowl valley in the hills. The river Syahi Gad enters from the
 * NE, runs below the haveli spur, under the iron bridge and past Kaal Ghat, and leaves through a
 * gorge in the S. The old highway comes in over the SW pass from the bypass-tunnel junction (Bhola
 * Dhaba) and descends past the terraces and the Bhairav Mandir to the bus stand. A gated service
 * road climbs to the relay station on the +120 m ridge in the N.
 *
 * Pad heights are relative to the bazaar chowk. Road points without a height follow the ground.
 */
export const KALAGHAT = WorldLayoutSchema.parse({
  id: 'world:kalaghat',
  seed: 1986,
  halfExtentM: 1024,
  playableHalfExtentM: 950,
  chunkSizeM: 64,

  terrain: {
    datum: [0, 0],
    bowl: {
      center: [-60, 20],
      exponent: 4,
      innerRadiusM: 560,
      outerRadiusM: 1080,
      // N, NE, E, SE, S, SW, W, NW. The SW is the highway's pass, the S the river's gorge.
      rimHeightsM: [320, 290, 300, 260, 240, 110, 290, 330],
    },
    hills: { amplitudeM: 16, wavelengthM: 420, octaves: 4 },
    mountains: { amplitudeM: 70, wavelengthM: 320, octaves: 5 },
    detail: { amplitudeM: 0.6, wavelengthM: 18, octaves: 3 },
    warp: { amplitudeM: 70, wavelengthM: 650 },
  },

  ridges: [
    // The shoulder the relay station stands on, seen from the whole valley.
    {
      id: 'ridge:relay',
      points: [
        [-380, 820],
        [100, 770],
        [560, 840],
      ],
      crestM: 124,
      halfWidthM: 170,
    },
    // The spur the Rawat Haveli sits on, above the river.
    {
      id: 'ridge:haveli-spur',
      points: [
        [520, 420],
        [620, 260],
      ],
      crestM: 40,
      halfWidthM: 120,
    },
  ],

  // Big pads first: a later pad inside an earlier one keeps its own height.
  pois: [
    {
      id: 'poi:bazaar',
      name: 'Bazaar & chowk',
      position: [0, 0],
      pad: { heightM: 0, radiusM: 70, blendM: 50, ground: { gravel: 0.5, mud: 0.5 } },
    },
    {
      id: 'poi:post-exchange',
      name: 'Post Office & Telephone Exchange',
      position: [70, 40],
      pad: { heightM: 1.5, radiusM: 22, blendM: 14, ground: { gravel: 0.7, mud: 0.3 } },
    },
    {
      id: 'poi:talkies',
      name: 'Rajmahal Talkies',
      position: [-60, 30],
      pad: { heightM: 1, radiusM: 24, blendM: 14, ground: { gravel: 0.7, mud: 0.3 } },
    },
    {
      id: 'poi:bus-stand',
      name: 'Bus stand',
      position: [40, -60],
      pad: { heightM: -1, radiusM: 26, blendM: 16, ground: { gravel: 0.8, mud: 0.2 } },
    },
    {
      id: 'poi:phc-hostel',
      name: 'PHC & school hostel',
      position: [-420, 150],
      pad: { heightM: 6, radiusM: 45, blendM: 30, ground: { gravel: 0.4, grass: 0.4, mud: 0.2 } },
    },
    {
      id: 'poi:mandir',
      name: 'Bhairav Mandir',
      position: [-160, -260],
      pad: { heightM: 4, radiusM: 28, blendM: 22, ground: { gravel: 0.6, grass: 0.4 } },
    },
    {
      id: 'poi:haveli',
      name: 'Rawat Haveli',
      position: [620, 260],
      pad: { heightM: 36, radiusM: 45, blendM: 35, ground: { gravel: 0.5, grass: 0.5 } },
    },
    {
      id: 'poi:baoli',
      name: 'Baoli (stepwell)',
      position: [660, 220],
      pad: { heightM: 30, radiusM: 18, blendM: 12, ground: { mud: 0.6, grass: 0.4 } },
    },
    { id: 'poi:iron-bridge', name: 'Iron bridge', position: [380, -250], yawDeg: 90 },
    {
      id: 'poi:kaal-ghat',
      name: 'Kaal Ghat & bargad',
      position: [460, -360],
      pad: { heightM: -6, radiusM: 34, blendM: 20, ground: { mud: 0.7, gravel: 0.3 } },
    },
    {
      id: 'poi:relay-station',
      name: 'Relay Station & mast',
      position: [100, 760],
      pad: { heightM: 120, radiusM: 40, blendM: 35, ground: { gravel: 0.7, grass: 0.3 } },
    },
    {
      id: 'poi:staff-quarters',
      name: 'Staff quarters',
      position: [40, 690],
      pad: { heightM: 108, radiusM: 30, blendM: 25, ground: { grass: 0.6, gravel: 0.4 } },
    },
    { id: 'poi:terraces', name: 'Terraced fields', position: [-320, -520] },
    { id: 'poi:landslide-scar', name: 'Landslide scar', position: [-600, 420] },
    {
      id: 'poi:dhaba',
      name: 'Bhola Dhaba & junction',
      position: [-860, -720],
      pad: { heightM: 74, radiusM: 40, blendM: 30, ground: { gravel: 0.6, mud: 0.4 } },
    },
  ],

  roads: [
    {
      id: 'road:highway',
      kind: 'highway',
      widthM: 7,
      shoulderM: 2.5,
      from: 'poi:dhaba',
      to: 'poi:bus-stand',
      points: [
        [-860, -720],
        [-790, -690],
        [-720, -700],
        [-660, -650],
        [-700, -590],
        [-620, -540],
        [-520, -500],
        [-420, -440],
        [-300, -400],
        [-200, -320],
        [-120, -210],
        [-40, -120],
        [40, -60],
      ],
    },
    {
      id: 'road:ridge-service',
      kind: 'service',
      widthM: 4.5,
      shoulderM: 1.5,
      from: 'poi:bazaar',
      to: 'poi:relay-station',
      points: [
        [10, 60],
        [40, 170],
        [130, 280],
        [50, 380],
        [170, 480],
        [70, 590],
        [40, 690],
        [100, 760],
      ],
    },
    {
      id: 'road:haveli-drive',
      kind: 'drive',
      widthM: 4,
      shoulderM: 1.5,
      from: 'poi:post-exchange',
      to: 'poi:haveli',
      points: [
        [70, 40],
        [180, 90],
        [320, 150],
        [470, 210],
        [620, 260],
      ],
    },
    {
      id: 'road:phc-lane',
      kind: 'lane',
      widthM: 4,
      shoulderM: 1,
      from: 'poi:talkies',
      to: 'poi:phc-hostel',
      points: [
        [-60, 30],
        [-180, 60],
        [-300, 120],
        [-420, 150],
      ],
    },
    {
      id: 'road:ghat-road',
      kind: 'lane',
      widthM: 5,
      shoulderM: 1.5,
      from: 'poi:bus-stand',
      to: 'poi:kaal-ghat',
      points: [
        [40, -60],
        [160, -140],
        [290, -215],
        [380, -250],
        [440, -300],
        [460, -360],
      ],
    },
    {
      id: 'road:mandir-lane',
      kind: 'lane',
      widthM: 3.5,
      shoulderM: 1,
      to: 'poi:mandir',
      points: [
        [-120, -210],
        [-140, -240],
        [-160, -260],
      ],
    },
  ],

  river: {
    id: 'river:syahi-gad',
    name: 'Syahi Gad',
    points: [
      [1000, 1000, 60],
      [880, 760, 34],
      [790, 520, 18],
      [720, 330, 7],
      [700, 190, 2],
      [600, 20, -4],
      [470, -130, -8],
      [380, -250, -11],
      [420, -370, -13],
      [440, -520, -15],
      [500, -720, -18],
      [540, -1000, -22],
    ],
    widthM: 18,
    bankM: 6,
    wallSlope: 0.7,
  },

  biomes: {
    default: 'forest',
    zones: [
      { biome: 'town', center: [0, 0], radiusM: 150, blendM: 60 },
      { biome: 'meadow', center: [100, 750], radiusM: 110, blendM: 60 },
      { biome: 'meadow', center: [-420, 150], radiusM: 70, blendM: 40 },
      { biome: 'meadow', center: [620, 260], radiusM: 70, blendM: 40 },
      { biome: 'meadow', center: [-860, -720], radiusM: 80, blendM: 40 },
      { biome: 'terraces', center: [-320, -520], radiusM: 120, blendM: 40, stepM: 2.2 },
      { biome: 'scar', center: [-600, 420], radiusM: 90, blendM: 40 },
    ],
    ground: {
      forest: { 'forest-floor': 0.85, mud: 0.15 },
      meadow: { grass: 0.85, mud: 0.15 },
      town: { gravel: 0.5, mud: 0.5 },
      terraces: { grass: 0.55, mud: 0.45 },
      scar: { mud: 0.6, gravel: 0.4 },
    },
  },
  shoulderGround: { gravel: 0.7, mud: 0.3 },
  bankGround: { mud: 1 },

  exclusions: [
    { center: [100, 760], radiusM: 60, reason: 'the mast and its guy wires' },
    { center: [380, -250], radiusM: 30, reason: 'the iron bridge approaches' },
    {
      center: [-860, -720],
      radiusM: 55,
      reason: 'the junction, the dhaba yard and the parked truck',
    },
  ],

  spawn: { poi: 'poi:dhaba', yawDeg: -135 },
});
