import { LevelSchema } from '../schemas/level.schema';
import { GREYBOX_PALETTE } from './greybox';

/**
 * The asset viewer (BUILD_PLAN P3.4/P3.8, `?level=assets`): a walled stone yard with every
 * registry asset in a row ahead of the spawn, lit by a bright moon from behind the player.
 */
export const ASSET_VIEWER = LevelSchema.parse({
  id: 'level:assets',
  showcase: 'assets',
  spawn: { position: [0, 0, 6], yawDeg: 0 },
  markers: { spawn: [0, 0, 6], gallery: [0, 0, -2] },
  solids: [
    { kind: 'box', center: [0, -0.5, 0], size: [40, 1, 40], surface: 'stone' },
    { kind: 'box', center: [0, 0.75, -19.75], size: [40, 1.5, 0.5], surface: 'stone' },
    { kind: 'box', center: [0, 0.75, 19.75], size: [40, 1.5, 0.5], surface: 'stone' },
    { kind: 'box', center: [-19.75, 0.75, 0], size: [0.5, 1.5, 39], surface: 'stone' },
    { kind: 'box', center: [19.75, 0.75, 0], size: [0.5, 1.5, 39], surface: 'stone' },
  ],
  palette: GREYBOX_PALETTE,
  lighting: {
    background: '#0b0e14',
    ambient: { color: '#8a9ab8', intensity: 0.25 },
    moon: { color: '#c4d2ea', intensity: 2.2, position: [-12, 20, 25], shadowHalfExtentM: 18 },
  },
});
