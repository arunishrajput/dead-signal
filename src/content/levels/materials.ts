import { LevelSchema } from '../schemas/level.schema';
import { ASSET_VIEWER } from './assets';

/**
 * The material balls (BUILD_PLAN P3.5b, `?level=materials`): one ball per TSL node of
 * `engine/render/tsl/` in a row ahead of the spawn, in the asset viewer's yard and light.
 */
export const MATERIAL_BALLS = LevelSchema.parse({
  ...ASSET_VIEWER,
  id: 'level:materials',
  showcase: 'materials',
  markers: { spawn: [0, 0, 6], balls: [0, 0, -1] },
});
