import type { SurfaceId } from '@content/world/surfaces';
import type { QualityStore } from '@engine/render/quality';
import type { ReactElement } from 'react';
import type { CreatureSim } from '../creature';

export type FootprintsProps = {
  /** The creatures in play: prints are laid along the near ones' movement. */
  readonly creatures: () => readonly CreatureSim[];
  /** The ground's surface under (x, z) in the open world, or null (test levels). */
  readonly surfaceAt: ((x: number, z: number) => SurfaceId | null) | null;
  /** 0–1, how wet the ground is now (the weather's wetness). */
  readonly wetness: () => number;
  readonly quality: QualityStore;
};

/**
 * The Chudail's backward footprints (P13.8, GDD §8.1). A stub until brief P13-T8 fills it in:
 * nothing is drawn yet.
 */
export function Footprints(_props: FootprintsProps): ReactElement | null {
  return null;
}
