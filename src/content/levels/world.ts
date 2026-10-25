import { LevelSchema } from '../schemas/level.schema';
import { GREYBOX_PALETTE } from './greybox';

/**
 * The open world (BUILD_PLAN P4, `?level=world`): Kalaghat's terrain streamed in chunks. The spawn
 * and markers here are placeholders; the game puts the spawn at the layout's spawn POI (or
 * `?spawn=`) and adds one marker per POI, all on the terrain. A temporary moonlit night until time
 * of day and lighting arrive (P6).
 */
export const OPEN_WORLD = LevelSchema.parse({
  id: 'level:world',
  world: 'world:kalaghat',
  spawn: { position: [0, 0, 0], yawDeg: 0 },
  markers: {},
  solids: [],
  palette: GREYBOX_PALETTE,
  lighting: {
    background: '#0b0e14',
    ambient: { color: '#8a9ab8', intensity: 0.3 },
    moon: { color: '#c4d2ea', intensity: 1.6, position: [-300, 420, 260], shadowHalfExtentM: 40 },
  },
});
