import { WorldLayoutSchema } from '../schemas/world.schema';

/**
 * Kalaghat (GDD §6.1): a ≈2 × 2 km bowl valley in the hills. The river Syahi Gad enters from the
 * NE, runs below the haveli spur, under the iron bridge and past Kaal Ghat, and leaves through a
 * gorge in the S. The old highway comes in over the SW pass from the bypass-tunnel junction (Bhola
 * Dhaba) and descends past the terraces and the Bhairav Mandir to the bus stand. A gated service
 * road climbs to the relay station on the +120 m ridge in the N.
 *
 * Heights are relative to the bazaar chowk. Pads without a height sit at the natural ground's height
 * (the landscape is tuned so they land where the map wants them); road points without a height
 * follow the ground.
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
      center: [0, 0],
      exponent: 4,
      innerRadiusM: 600,
      outerRadiusM: 1080,
      // N, NE, E, SE, S, SW, W, NW. The SW is the highway's pass, the S the river's gorge.
      rimHeightsM: [320, 290, 300, 260, 240, 45, 290, 330],
      floorM: -8,
    },
    hills: { amplitudeM: 16, wavelengthM: 420, octaves: 4 },
    mountains: { amplitudeM: 70, wavelengthM: 320, octaves: 5 },
    detail: { amplitudeM: 0.6, wavelengthM: 18, octaves: 3 },
    warp: { amplitudeM: 70, wavelengthM: 650 },
    // The SW pass: a smooth saddle for the junction and the highway's switchbacks.
    calm: [{ center: [-760, -650], radiusM: 180, blendM: 140, keep: 0.15 }],
    embankment: { slope: 0.9, maxM: 40 },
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
      halfWidthM: 420,
    },
    // The hillside the landslide came down (the scar is on its south-east flank).
    {
      id: 'ridge:scar-hill',
      points: [
        [-860, 620],
        [-690, 500],
      ],
      crestM: 95,
      halfWidthM: 230,
    },
    // A low shoulder off the SW pass; the terraced fields step down its north-east flank.
    {
      id: 'ridge:terrace-hill',
      points: [
        [-560, -760],
        [-380, -600],
      ],
      crestM: 22,
      halfWidthM: 180,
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
      pad: { heightM: 0, radiusM: 70, blendM: 50, ground: { gravel: 0.6, mud: 0.4 } },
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
      pad: { radiusM: 45, blendM: 30, ground: { gravel: 0.4, grass: 0.4, mud: 0.2 } },
    },
    {
      id: 'poi:mandir',
      name: 'Bhairav Mandir',
      position: [-160, -260],
      pad: { radiusM: 28, blendM: 22, ground: { gravel: 0.6, grass: 0.4 } },
    },
    {
      id: 'poi:haveli',
      name: 'Rawat Haveli',
      position: [620, 260],
      pad: { radiusM: 45, blendM: 35, ground: { gravel: 0.5, grass: 0.5 } },
    },
    {
      id: 'poi:baoli',
      name: 'Baoli (stepwell)',
      position: [660, 220],
      pad: { radiusM: 18, blendM: 12, ground: { mud: 0.6, grass: 0.4 } },
    },
    { id: 'poi:iron-bridge', name: 'Iron bridge', position: [380, -250], yawDeg: 90 },
    {
      id: 'poi:kaal-ghat',
      name: 'Kaal Ghat & bargad',
      position: [460, -360],
      pad: { radiusM: 34, blendM: 20, ground: { mud: 0.7, gravel: 0.3 } },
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
      pad: { radiusM: 30, blendM: 25, ground: { grass: 0.6, gravel: 0.4 } },
    },
    { id: 'poi:terraces', name: 'Terraced fields', position: [-320, -520] },
    { id: 'poi:landslide-scar', name: 'Landslide scar', position: [-600, 420] },
    // The Deep Sthaan shrines (P12.4, `content/pois/deep-sthaan.ts`): save points on the road
    // verges (where the ground is level with the road), their mouths to the road. No pads: the
    // plinth runs down into the ground.
    {
      id: 'poi:sthaan-highway',
      name: 'Deep Sthaan (highway)',
      position: [-508.9, -488.3],
      yawDeg: 150,
    },
    {
      id: 'poi:sthaan-ghat',
      name: 'Deep Sthaan (ghat road)',
      position: [236.3, -194.3],
      yawDeg: 30,
    },
    {
      id: 'poi:sthaan-ridge',
      name: 'Deep Sthaan (relay road)',
      position: [-23.9, 418],
      yawDeg: -152,
    },
    // P16.1: the shrine on the old road between the barricade and the dhaba (the Prologue's
    // save), 100 m from the junction: out of its views and its shadows (the junction's draws).
    {
      id: 'poi:sthaan-old-road',
      name: 'Deep Sthaan (old road)',
      position: [-761.98, -687.96],
      yawDeg: -155.1,
    },
    // P16.7: four more on the roads the first nights walk (GDD §15: eight in all): the highway's
    // middle stretch, the PHC lane, the haveli drive, the relay road below the gate.
    {
      id: 'poi:sthaan-midway',
      name: 'Deep Sthaan (highway, midway)',
      position: [-251.74, -376.55],
      yawDeg: 162.8,
    },
    {
      id: 'poi:sthaan-phc-lane',
      name: 'Deep Sthaan (PHC lane)',
      position: [-238.61, 92.77],
      yawDeg: -153.4,
    },
    {
      id: 'poi:sthaan-haveli-drive',
      name: 'Deep Sthaan (haveli drive)',
      position: [248.25, 123.84],
      yawDeg: 161,
    },
    {
      id: 'poi:sthaan-relay-gate',
      name: 'Deep Sthaan (below the relay gate)',
      position: [3.16, 697.45],
      yawDeg: 14.3,
    },
    // P16.1: where the drive ends, the landslide barricade on the old highway east of the junction:
    // the story's spawn (no pad: the road's own surface; local +z along the road to the valley).
    { id: 'poi:barricade', name: 'Landslide barricade', position: [-735, -698], yawDeg: 98 },
    // P16.3: the woodcutter's clearing on the forest shortcut between the service road's
    // switchbacks (Night 1's first Chudail): a small flat on the slope.
    {
      id: 'poi:shortcut',
      name: 'Woodcutter’s clearing',
      position: [45, 473],
      pad: { radiusM: 8, blendM: 7, ground: { mud: 0.7, grass: 0.3 } },
    },
    {
      id: 'poi:dhaba',
      name: 'Bhola Dhaba & junction',
      position: [-860, -720],
      // The prefab's fronts (local +z) face the road, south of the dhaba (P10.6).
      yawDeg: 180,
      pad: { radiusM: 40, blendM: 30, ground: { gravel: 0.6, mud: 0.4 } },
    },
  ],

  roads: [
    {
      id: 'road:highway',
      kind: 'highway',
      maxGrade: 0.08,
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
        [-200, -360],
        [-60, -270],
        [-20, -140],
        [40, -60],
      ],
    },
    {
      id: 'road:ridge-service',
      kind: 'service',
      // A steep, gated service road: 120 m of climb in about a kilometre.
      maxGrade: 0.15,
      widthM: 4.5,
      shoulderM: 1.5,
      from: 'poi:bazaar',
      to: 'poi:relay-station',
      points: [
        [10, 60],
        [40, 170],
        [100, 280],
        [180, 360],
        // Zigzags up the ridge's face.
        [-30, 420],
        [190, 470],
        [-30, 530],
        [190, 590],
        [40, 690],
        [-30, 715],
        [100, 760],
      ],
    },
    {
      id: 'road:haveli-drive',
      kind: 'drive',
      maxGrade: 0.1,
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
      maxGrade: 0.12,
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
      maxGrade: 0.1,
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
      maxGrade: 0.14,
      widthM: 3.5,
      shoulderM: 1,
      to: 'poi:mandir',
      points: [
        [-60, -270],
        [-110, -262],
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
    depthM: 4,
    widthM: 18,
    bankM: 6,
    wallSlope: 1.2,
    wallCurve: 0.012,
    wallRoughnessM: 30,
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
      // A sacred deodar grove round the Bhairav Mandir (P5.2).
      { biome: 'grove', center: [-160, -260], radiusM: 70, blendM: 40 },
    ],
    ground: {
      forest: { 'forest-floor': 0.85, mud: 0.15 },
      meadow: { grass: 0.85, mud: 0.15 },
      town: { gravel: 0.5, mud: 0.5 },
      terraces: { grass: 0.55, mud: 0.45 },
      scar: { mud: 0.6, gravel: 0.4 },
      grove: { 'forest-floor': 0.9, mud: 0.1 },
    },
  },
  shoulderGround: { gravel: 0.7, mud: 0.3 },
  bankGround: { mud: 1 },
  surfaces: {
    ground: { grass: 'grass', 'forest-floor': 'dirt', mud: 'mud', gravel: 'gravel' },
    rock: 'stone',
  },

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
