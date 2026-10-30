import { LevelSchema } from '../schemas/level.schema';
import { GREYBOX_PALETTE } from './greybox';

/**
 * The building kit showcase (BUILD_PLAN P10.1, `?level=kit`): on a flat yard, three assembled
 * samples face the spawn (a two-storey lime-washed house with a slate roof, a balcony and
 * chhajjas; a shop with a half-open rolling shutter under a tin lean-to; a tin-roofed brick shack),
 * and behind them rows of every catalogue piece: walls, roofs, then the rest. Markers: each
 * sample's footprint corner (x, z min; fronts face +z), the start of each row, and `houseSide`,
 * a spot 1.5 m off the house's solid +x wall (face −x, yaw 90°, to walk into it). On the right,
 * the P10.2 test prefab (`content/pois/test-prefab.ts`) built through the time-sliced POI builder
 * at the `prefab` marker, turned −90° so its fronts face the spawn side (−x); `prefabView` looks
 * at it from 12 m off (face +x, yaw −90°).
 */
export const KIT_LEVEL = LevelSchema.parse({
  id: 'level:kit',
  showcase: 'kit',
  spawn: { position: [0, 0, 18], yawDeg: 0 },
  markers: {
    spawn: [0, 0, 18],
    house: [-14, 0, -2],
    shop: [-2.5, 0, -1],
    shack: [8, 0, 0],
    houseSide: [-5.5, 0, -1],
    walls: [-28, 0, -12],
    roofs: [-28, 0, -26],
    pieces: [-28, 0, -40],
    prefab: [36, 0, -4],
    prefabView: [17, 0, 1],
  },
  solids: [{ kind: 'box', center: [0, -0.5, -14], size: [84, 1, 88], surface: 'dirt' }],
  palette: GREYBOX_PALETTE,
  lighting: {
    background: '#0b0e14',
    ambient: { color: '#8a9ab8', intensity: 0.22 },
    // A bright moon from behind-left of the spawn, so the fronts are lit.
    moon: { color: '#c4d2ea', intensity: 2, position: [-22, 30, 34], shadowHalfExtentM: 46 },
  },
});

/** The POI prefab `?level=kit` builds (P10.2): which, at which marker, at what yaw. */
export const KIT_PREFAB = { poi: 'poi:test', marker: 'prefab', yawDeg: -90 } as const;
