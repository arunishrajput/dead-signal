import type { Vec3Tuple } from '@content/schemas/level.schema';
import type { AssetRecord } from '@engine/assets';

/** What the asset viewer shows as exhibits: models and texture sets, in id order. */
export function galleryIds<Id extends string>(
  ids: readonly Id[],
  get: (id: Id) => AssetRecord,
): Id[] {
  return ids.filter((id) => {
    const type = get(id).type;
    return type === 'model' || type === 'texture';
  });
}

/** Exhibit `index` of `count` in a row centred on `origin` along x, `spacingM` apart. Pure. */
export function exhibitPosition(
  index: number,
  count: number,
  origin: Vec3Tuple,
  spacingM: number,
): Vec3Tuple {
  const start = origin[0] - ((count - 1) * spacingM) / 2;
  return [start + index * spacingM, origin[1], origin[2]];
}

/** The index of the exhibit nearest to `x` (the row runs along x). Pure. */
export function nearestExhibit(
  x: number,
  count: number,
  origin: Vec3Tuple,
  spacingM: number,
): number {
  if (count <= 0) return -1;
  const start = origin[0] - ((count - 1) * spacingM) / 2;
  return Math.min(count - 1, Math.max(0, Math.round((x - start) / spacingM)));
}

/** The scene name of an exhibit's group, so the viewer can find its bounds. */
export const exhibitName = (id: string): string => `exhibit:${id}`;
