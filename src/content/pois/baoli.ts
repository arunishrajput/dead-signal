import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The baoli (P17.1, GDD §2.3, §4 Night 3): the Rawats' stepwell below the haveli's terrace, where Kamini drowned in 1979; its water lowered level by level with sluice valves. Built by brief P17-T1-haveli-baoli.
 */
const input: PoiPrefabInput = {
  id: 'prefab:baoli',
  poi: 'poi:baoli',
};

export const BAOLI_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
